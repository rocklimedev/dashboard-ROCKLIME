-- 1. Add quotationType to quotations
SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE quotations ADD COLUMN quotationType VARCHAR(16) NULL',
        'SELECT "quotationType already exists"'
    )
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'quotations'
      AND COLUMN_NAME = 'quotationType'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- 2. Add quotationLayoutId to site_maps
SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE site_maps ADD COLUMN quotationLayoutId CHAR(36) NULL',
        'SELECT "quotationLayoutId already exists"'
    )
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'site_maps'
      AND COLUMN_NAME = 'quotationLayoutId'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- 3. Add shipTo to site_maps
SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE site_maps ADD COLUMN shipTo CHAR(36) NULL',
        'SELECT "shipTo already exists"'
    )
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'site_maps'
      AND COLUMN_NAME = 'shipTo'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- 4. Add unique index on quotationLayoutId
SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'CREATE UNIQUE INDEX uq_site_maps_quotation_layout ON site_maps (quotationLayoutId)',
        'SELECT "Unique index already exists"'
    )
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'site_maps'
      AND INDEX_NAME = 'uq_site_maps_quotation_layout'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- 5. Add customer/site index
SET @sql = (
    SELECT IF(
        COUNT(*) = 0,
        'CREATE INDEX ix_site_maps_customer_site ON site_maps (customerId, shipTo, updatedAt)',
        'SELECT "Customer site index already exists"'
    )
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'site_maps'
      AND INDEX_NAME = 'ix_site_maps_customer_site'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- 6. Migrate quotation floor data into site_maps
INSERT INTO site_maps (
    id,
    name,
    customerId,
    shipTo,
    quotationId,
    quotationLayoutId,
    totalFloors,
    floorDetails,
    items,
    status,
    createdAt,
    updatedAt
)
SELECT
    UUID(),
    COALESCE(NULLIF(q.reference_number, ''), 'Quotation layout'),
    q.customerId,
    q.shipTo,
    q.quotationId,
    q.quotationId,
    JSON_LENGTH(q.floors),
    q.floors,
    JSON_ARRAY(),
    'converted',
    q.createdAt,
    q.updatedAt
FROM quotations q
LEFT JOIN site_maps s
    ON s.quotationLayoutId = q.quotationId
WHERE
    s.id IS NULL
    AND q.customerId IS NOT NULL
    AND JSON_TYPE(q.floors) = 'ARRAY'
    AND JSON_LENGTH(q.floors) > 0;

    CREATE TABLE `manual_gate_passes` (
    `id` CHAR(36) NOT NULL,
    `timeOut` DATETIME NOT NULL,
    `document` JSON NOT NULL,
    `createdAt` DATETIME NOT NULL,
    `updatedAt` DATETIME NOT NULL,
    PRIMARY KEY (`id`),
    INDEX `manual_gate_passes_timeOut_id` (`timeOut`, `id`)
);
ALTER TABLE `quotations`
ADD COLUMN `dealId` CHAR(36) NULL;

CREATE INDEX `quotations_dealId`
ON `quotations` (`dealId`);


ALTER TABLE `orders`
ADD COLUMN `dealId` CHAR(36) NULL;

CREATE INDEX `orders_dealId`
ON `orders` (`dealId`);

START TRANSACTION;

SELECT
    JSON_UNQUOTE(JSON_SEARCH(`value`, 'one', 'crm', NULL, '$.entries[*].key')),
    JSON_UNQUOTE(JSON_SEARCH(`value`, 'one', 'operations', NULL, '$.entries[*].key')),
    JSON_UNQUOTE(JSON_SEARCH(`value`, 'one', 'inventory', NULL, '$.entries[*].key'))
INTO @crm_path, @operations_path, @inventory_path
FROM `app_settings`
WHERE `key` = 'apps'
FOR UPDATE;

UPDATE `app_settings`
SET `value` = JSON_SET(
        `value`, REPLACE(@crm_path, '.key', '.name'), 'Deals'
    ),
    `updatedAt` = NOW()
WHERE `key` = 'apps'
  AND JSON_UNQUOTE(JSON_EXTRACT(`value`, REPLACE(@crm_path, '.key', '.name'))) = 'CRM';

UPDATE `app_settings`
SET `value` = JSON_SET(
        `value`,
        @operations_path, 'inventory',
        REPLACE(@operations_path, '.key', '.name'), 'Inventory'
    ),
    `updatedAt` = NOW()
WHERE `key` = 'apps'
  AND @operations_path IS NOT NULL
  AND @inventory_path IS NULL;

COMMIT;

SELECT JSON_PRETTY(`value`) AS `app_registry`
FROM `app_settings`
WHERE `key` = 'apps';

-- 1. Add new columns
ALTER TABLE `stock_counts`
ADD COLUMN `activeWarehouseId` CHAR(36) NULL,
ADD COLUMN `scopeProductIds` JSON NULL;


-- 2. Select the latest DRAFT for each warehouse
-- and assign its warehouse ID as activeWarehouseId.

UPDATE `stock_counts` sc
JOIN (
    SELECT id, warehouseId
    FROM (
        SELECT
            id,
            warehouseId,
            ROW_NUMBER() OVER (
                PARTITION BY warehouseId
                ORDER BY createdAt DESC, id DESC
            ) AS rn
        FROM stock_counts
        WHERE status = 'DRAFT'
    ) ranked
    WHERE rn = 1
) latest ON latest.id = sc.id
SET sc.activeWarehouseId = latest.warehouseId;


-- 3. Cancel duplicate DRAFT stock counts,
-- keeping only the latest one per warehouse.

UPDATE `stock_counts` sc
JOIN (
    SELECT id
    FROM (
        SELECT
            id,
            ROW_NUMBER() OVER (
                PARTITION BY warehouseId
                ORDER BY createdAt DESC, id DESC
            ) AS rn
        FROM stock_counts
        WHERE status = 'DRAFT'
    ) ranked
    WHERE rn > 1
) duplicates ON duplicates.id = sc.id
SET sc.status = 'CANCELLED';


-- 4. Remove uncounted lines belonging to DRAFT stock counts.
DELETE FROM `stock_count_lines`
WHERE `countId` IN (
    SELECT id
    FROM `stock_counts`
    WHERE `activeWarehouseId` IS NOT NULL
)
AND `countedQty` IS NULL;


-- 5. Enforce one active stock count per warehouse.
CREATE UNIQUE INDEX `uq_stock_count_active_godown`
ON `stock_counts` (`activeWarehouseId`);
CREATE TABLE `delivery_challans` (
    `dispatchId` CHAR(36) NOT NULL,
    `challanNo` VARCHAR(80) NOT NULL,
    `document` JSON NOT NULL,
    `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`dispatchId`),
    UNIQUE KEY `uq_delivery_challans_challanNo` (`challanNo`)
);
CREATE TABLE `dispatch_gate_passes` (
    `dispatchId` CHAR(36) NOT NULL,
    `document` JSON NULL,
    `timeOut` DATETIME NULL,
    `deletedAt` DATETIME NULL,
    PRIMARY KEY (`dispatchId`)
);

CREATE TABLE IF NOT EXISTS `deal_document_files` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,

    `typeCode` VARCHAR(40)
        CHARACTER SET utf8mb4
        COLLATE utf8mb4_0900_ai_ci
        NOT NULL,

    `origin` VARCHAR(10) NOT NULL,
    `sourceId` VARCHAR(100) DEFAULT NULL,
    `filename` VARCHAR(255) NOT NULL,
    `storageKey` CHAR(36) NOT NULL,
    `mimeType` VARCHAR(100) NOT NULL,
    `sizeBytes` INT NOT NULL,
    `createdBy` VARCHAR(255) NOT NULL,
    `createdAt` DATETIME NOT NULL,

    PRIMARY KEY (`id`),

    UNIQUE KEY `uq_deal_document_files_deal_type`
        (`dealId`, `typeCode`),

    CONSTRAINT `fk_deal_document_files_deal`
        FOREIGN KEY (`dealId`)
        REFERENCES `crm_deals` (`id`)
        ON DELETE CASCADE,

    CONSTRAINT `fk_deal_document_files_type`
        FOREIGN KEY (`typeCode`)
        REFERENCES `document_types` (`code`)

) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_0900_ai_ci;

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
CREATE TABLE IF NOT EXISTS `deal_document_files` (
    `id` CHAR(36) NOT NULL,

    `dealId` CHAR(36) NOT NULL,

    `typeCode` VARCHAR(40)
        CHARACTER SET utf8mb4
        COLLATE utf8mb4_unicode_ci
        NOT NULL,

    `origin` VARCHAR(10) NOT NULL,

    `sourceId` VARCHAR(100) DEFAULT NULL,

    `filename` VARCHAR(255) NOT NULL,

    `storageKey` CHAR(36) NOT NULL,

    `mimeType` VARCHAR(100) NOT NULL,

    `sizeBytes` INT NOT NULL,

    `createdBy` VARCHAR(255) NOT NULL,

    `createdAt` DATETIME NOT NULL,

    PRIMARY KEY (`id`),

    UNIQUE KEY `uq_deal_document_files_deal_type`
        (`dealId`, `typeCode`),

    CONSTRAINT `fk_deal_document_files_deal`
        FOREIGN KEY (`dealId`)
        REFERENCES `crm_deals` (`id`)
        ON DELETE CASCADE,

    CONSTRAINT `fk_deal_document_files_type`
        FOREIGN KEY (`typeCode`)
        REFERENCES `document_types` (`code`)

) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_0900_ai_ci;

-- ============================================
-- DOCUMENT TYPES
-- ============================================

CREATE TABLE IF NOT EXISTS `document_types` (
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `sourceGroup` VARCHAR(40) NULL,
    PRIMARY KEY (`code`),
    UNIQUE KEY `uq_document_types_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ============================================
-- INSERT DOCUMENT TYPES
-- ============================================

INSERT INTO `document_types` (`code`, `name`, `sourceGroup`)
VALUES
    ('quotation', 'Quotation', 'quotations'),
    ('order', 'Sales order', 'orders'),
    ('dispatch', 'Dispatch', 'dispatches'),
    ('invoice', 'Tax invoice', 'invoices'),
    ('gate_pass', 'Gate pass', 'dispatches'),
    ('delivery_challan', 'Delivery challan', 'challans'),
    ('credit_note', 'Credit note', NULL),
    ('purchase_order', 'Purchase order', NULL),
    ('delivery_proof', 'Delivery proof', NULL),
    ('receiving', 'Receiving document', NULL),
    ('payment_receipt', 'Payment receipt', NULL),
    ('agreement', 'Agreement', NULL),
    ('other', 'Other', NULL)
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `sourceGroup` = VALUES(`sourceGroup`);


-- ============================================
-- DEAL DOCUMENT FILES
-- ============================================

CREATE TABLE IF NOT EXISTS `deal_document_files` (
    `id` CHAR(36) NOT NULL,

    `dealId` CHAR(36) NOT NULL,

    `typeCode` VARCHAR(40) NOT NULL,

    `origin` VARCHAR(10) NOT NULL,

    `sourceId` VARCHAR(100) NULL,

    `filename` VARCHAR(255) NOT NULL,

    `storageKey` CHAR(36) NOT NULL,

    `mimeType` VARCHAR(100) NOT NULL,

    `sizeBytes` INT NOT NULL,

    `createdBy` VARCHAR(255) NOT NULL,

    `createdAt` DATETIME NOT NULL,

    PRIMARY KEY (`id`),

    CONSTRAINT `fk_deal_document_files_deal`
        FOREIGN KEY (`dealId`)
        REFERENCES `crm_deals` (`id`)
        ON DELETE CASCADE,

    CONSTRAINT `fk_deal_document_files_type`
        FOREIGN KEY (`typeCode`)
        REFERENCES `document_types` (`code`),

    UNIQUE KEY `uq_deal_document_files_deal_type`
        (`dealId`, `typeCode`)

) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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


ALTER TABLE `products`
ADD COLUMN `flatPrice` DECIMAL(12, 2) NULL;