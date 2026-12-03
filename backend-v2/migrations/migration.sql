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
