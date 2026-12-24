-- MySQL 8. Run this file on its own after 20261202000200-deal-documents.
-- Use one connection with stop-on-error enabled, without concurrent CRM imports.
-- Only quotation/order ownership is persisted. The documents module resolves
-- dispatches, invoices, gate passes, challans and credit notes through those links.
-- No PDF files, financial values, historical stages or external CRM IDs are invented.

DROP TEMPORARY TABLE IF EXISTS hist_targets, hist_conflicts, hist_documents;
CREATE TEMPORARY TABLE hist_documents (
  customerId CHAR(36) COLLATE utf8mb4_bin,
  kind CHAR(1) NOT NULL,
  docId CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  linkedDeal CHAR(36) COLLATE utf8mb4_bin,
  documentDate DATETIME NOT NULL,
  PRIMARY KEY (kind, docId),
  KEY (customerId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TEMPORARY TABLE hist_conflicts (
  customerId CHAR(36) COLLATE utf8mb4_bin,
  reason VARCHAR(100) NOT NULL,
  KEY (customerId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TEMPORARY TABLE hist_targets (
  customerId CHAR(36) COLLATE utf8mb4_bin PRIMARY KEY,
  dealId CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  newDeal BOOLEAN NOT NULL,
  firstDate DATETIME NOT NULL,
  quotationId CHAR(36) COLLATE utf8mb4_bin,
  orderId CHAR(36) COLLATE utf8mb4_bin
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
START TRANSACTION;

INSERT INTO hist_documents
SELECT customerId, 'Q', quotationId, dealId, createdAt FROM quotations
UNION ALL
SELECT createdFor, 'O', id, dealId, createdAt FROM orders;

-- Quarantine the whole customer group on inconsistent ownership. Check both
-- current dealId and legacy links in crm_deals before filling either direction.
INSERT INTO hist_conflicts
SELECT DISTINCT h.customerId, 'Missing customer or customer ID'
FROM hist_documents h LEFT JOIN customers c ON c.customerId = h.customerId
WHERE c.customerId IS NULL OR TRIM(h.customerId) = '';

INSERT INTO hist_conflicts
SELECT h.customerId, 'Existing document link has no matching customer deal'
FROM hist_documents h LEFT JOIN crm_deals d ON d.id = h.linkedDeal
WHERE h.linkedDeal IS NOT NULL AND (d.id IS NULL OR NOT (d.customerId <=> h.customerId));

INSERT INTO hist_conflicts
SELECT h.customerId, 'Legacy deal points to another customer or conflicting deal'
FROM hist_documents h JOIN crm_deals d
  ON (h.kind = 'Q' AND d.quotationId = h.docId) OR (h.kind = 'O' AND d.orderId = h.docId)
WHERE NOT (d.customerId <=> h.customerId) OR (h.linkedDeal IS NOT NULL AND h.linkedDeal <> d.id);

INSERT INTO hist_conflicts
SELECT d.customerId, 'Existing deal has an inconsistent primary quotation or order'
FROM crm_deals d
LEFT JOIN quotations q ON q.quotationId = d.quotationId
LEFT JOIN orders o ON o.id = d.orderId
WHERE (d.quotationId IS NOT NULL AND NOT (q.customerId <=> d.customerId))
   OR (d.orderId IS NOT NULL AND NOT (o.createdFor <=> d.customerId));

INSERT INTO hist_conflicts
SELECT o.createdFor, 'Order and quotation customers disagree or quotation is missing'
FROM orders o LEFT JOIN quotations q ON q.quotationId = o.quotationId
WHERE o.quotationId IS NOT NULL AND NOT (q.customerId <=> o.createdFor);

INSERT INTO hist_conflicts
SELECT o.createdFor, 'Invoice and order customers disagree'
FROM tax_invoices i JOIN orders o ON o.id = i.orderId
WHERE i.customerId IS NOT NULL AND NOT (i.customerId <=> o.createdFor);

INSERT INTO hist_conflicts
SELECT COALESCE(o.createdFor, q.customerId), 'Dispatch parents are missing or disagree'
FROM order_dispatches s
LEFT JOIN orders o ON o.id = s.orderId
LEFT JOIN quotations q ON q.quotationId = s.quotationId
WHERE s.orderId IS NOT NULL AND s.quotationId IS NOT NULL
  AND (o.id IS NULL OR q.quotationId IS NULL OR NOT (o.createdFor <=> q.customerId));

INSERT INTO hist_conflicts
SELECT customerId, 'Multiple customer deals need manual assignment'
FROM crm_deals WHERE customerId IS NOT NULL GROUP BY customerId HAVING COUNT(*) > 1;

INSERT INTO hist_conflicts
SELECT c.customerId, 'Customer name required for new deal'
FROM customers c LEFT JOIN crm_deals d ON d.customerId = c.customerId
WHERE d.id IS NULL AND NULLIF(TRIM(c.name), '') IS NULL;

-- One target per customer with unassigned history. Rank each kind separately
-- to populate empty legacy pointers deterministically, retaining all documents.
INSERT INTO hist_targets (customerId, dealId, newDeal, firstDate, quotationId, orderId)
SELECT h.customerId, COALESCE(MAX(d.id), UUID()), COUNT(d.id) = 0, MIN(h.documentDate),
       MAX(CASE WHEN h.kind = 'Q' AND h.rn = 1 THEN h.docId END),
       MAX(CASE WHEN h.kind = 'O' AND h.rn = 1 THEN h.docId END)
FROM (
  SELECT a.*, ROW_NUMBER() OVER (
    PARTITION BY customerId, kind ORDER BY documentDate DESC, docId DESC
  ) AS rn FROM hist_documents a
) h
JOIN customers c ON c.customerId = h.customerId
LEFT JOIN crm_deals d ON d.customerId = h.customerId
LEFT JOIN hist_conflicts x ON x.customerId = h.customerId
WHERE x.customerId IS NULL
GROUP BY h.customerId
HAVING COUNT(h.linkedDeal) < COUNT(*);

INSERT INTO crm_deals
  (id, customerId, title, contactName, phone, email, company, customerType,
   source, stage, quotationId, orderId, createdAt, stageEnteredAt, updatedAt)
SELECT t.dealId, c.customerId, TRIM(c.name), TRIM(c.name), c.mobileNumber, c.email,
       c.companyName, c.customerType, 'Historical documents',
       IF(t.orderId IS NULL, 'quote', 'order'), t.quotationId, t.orderId,
       t.firstDate, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM hist_targets t JOIN customers c ON c.customerId = t.customerId
WHERE t.newDeal = 1;
SET @historical_deals_created = ROW_COUNT();

UPDATE crm_deals d JOIN hist_targets t ON d.id = t.dealId AND d.customerId = t.customerId
SET d.quotationId = COALESCE(d.quotationId, t.quotationId),
    d.orderId = COALESCE(d.orderId, t.orderId), d.updatedAt = CURRENT_TIMESTAMP
WHERE t.newDeal = 0;

UPDATE quotations q JOIN hist_targets t ON t.customerId = q.customerId
SET q.dealId = t.dealId WHERE q.dealId IS NULL;
SET @historical_quotes_linked = ROW_COUNT();

UPDATE orders o JOIN hist_targets t ON t.customerId = o.createdFor
SET o.dealId = t.dealId WHERE o.dealId IS NULL;
SET @historical_orders_linked = ROW_COUNT();

COMMIT;

SELECT @historical_deals_created AS dealsCreated,
       @historical_quotes_linked AS quotationsLinked,
       @historical_orders_linked AS ordersLinked;
SELECT h.customerId, c.name, h.kind, h.docId, x.reason
FROM hist_documents h JOIN hist_conflicts x ON x.customerId <=> h.customerId
LEFT JOIN customers c ON c.customerId = h.customerId
WHERE h.linkedDeal IS NULL ORDER BY h.customerId, h.kind, h.docId;
DROP TEMPORARY TABLE hist_targets, hist_conflicts, hist_documents;
