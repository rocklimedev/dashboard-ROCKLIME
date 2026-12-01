const { sendNotification } = require('../engagement/notification.controller');
const models = require('../../models');
const { Brand, Product, sequelize } = models;
const { replaceBrandCategories } = require('./brand-category-membership');
const { ActivityLog } = require('../../models');
const logActivity = require('../../utils/activityLogger');
const sharp = require('sharp');
const { uploadToFtp } = require('../../middleware/upload');
const ADMIN_USER_ID = '2ef0f07a-a275-4fe1-832d-fe9a5d145f60';

async function storeBrandLogo(file, existingValue) {
  if (!file) return existingValue;

  const image = await sharp(file.buffer).metadata().catch(() => null);
  if (!image || !['jpeg', 'png', 'gif', 'webp'].includes(image.format)) {
    throw Object.assign(new Error('Choose a JPG, PNG, GIF, or WebP image.'), { status: 400 });
  }

  try {
    return await uploadToFtp(file.buffer, `logo.${image.format}`, { remoteDir: '/brand_logos' });
  } catch (error) {
    console.error('Brand logo upload failed:', error);
    throw Object.assign(new Error('Could not upload the brand logo. Try again.'), { status: 502 });
  }
}

// Get total products of a brand
const getTotalProductOfBrand = async (req, res) => {
  try {
    const { brandId } = req.params;

    const totalProducts = await Product.count({
      where: { brandId },
    });

    res.status(200).json({ brandId, totalProducts });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Create a new brand
const createBrand = async (req, res) => {
  try {
    const { brandName, brandSlug, logo } = req.body;
    const logoUrl = await storeBrandLogo(req.file, logo);

    const brand = await sequelize.transaction(async (transaction) => {
      const created = await Brand.create(
        { brandName, brandSlug, logo: logoUrl || null },
        { transaction },
      );
      await replaceBrandCategories(models, created.id, req.body.parentCategoryIds, transaction);
      return created;
    });
    // Activity Log
    logActivity({
      userId: req.user?.userId || null,

      contextTag: ActivityLog.CONTEXT_TAGS.CATALOG,
      subContext: ActivityLog.SUB_CONTEXTS.BRAND,

      action: 'BRAND_CREATED',

      entityId: brand.brandId,
      entityName: brand.brandName,

      description: `Brand "${brand.brandName}" was created`,

      newValues: {
        brandId: brand.brandId,
        brandName: brand.brandName,
        brandSlug: brand.brandSlug,
        logo: brand.logo,
      },

      metadata: {
        createdBy: req.user?.userId || null,
      },

      req,
    }).catch(console.error);

    await sendNotification({
      userId: ADMIN_USER_ID,
      title: 'New Brand Created',
      message: `A new brand "${brandName}" with slug "${brandSlug}" has been created.`,
    });

    res.status(201).json(brand);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
};

// Get all brands
const getBrands = async (req, res) => {
  try {
    const brands = await Brand.findAll({
      order: [['brandName', 'ASC']],
    });
    res.status(200).json(brands);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Get a brand by ID
const getBrandById = async (req, res) => {
  try {
    const brand = await Brand.findByPk(req.params.id);
    if (brand) {
      res.status(200).json(brand);
    } else {
      res.status(404).json({ message: 'Brand not found' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

const updateBrand = async (req, res) => {
  try {
    const { id } = req.params;
    const { brandName, brandSlug, logo } = req.body;

    const brand = await Brand.findByPk(id);

    if (!brand) {
      return res.status(404).json({
        message: 'Brand not found.',
      });
    }

    const oldValues = {
      brandName: brand.brandName,
      brandSlug: brand.brandSlug,
      logo: brand.logo,
    };

    const updateData = {};

    if (brandName !== undefined) updateData.brandName = brandName;
    if (brandSlug !== undefined) updateData.brandSlug = brandSlug;
    const logoUrl = await storeBrandLogo(req.file, logo);
    if (logoUrl !== undefined) updateData.logo = logoUrl;

    await sequelize.transaction(async (transaction) => {
      await brand.reload({ transaction, lock: transaction.LOCK.UPDATE });
      await brand.update(updateData, { transaction });
      await replaceBrandCategories(models, brand.id, req.body.parentCategoryIds, transaction);
    });

    // Activity Log
    logActivity({
      userId: req.user?.userId || null,

      contextTag: ActivityLog.CONTEXT_TAGS.CATALOG,
      subContext: ActivityLog.SUB_CONTEXTS.BRAND,

      action: 'BRAND_UPDATED',

      entityId: brand.brandId,
      entityName: brand.brandName,

      description: `Brand "${brand.brandName}" was updated`,

      oldValues,

      newValues: {
        brandName: brand.brandName,
        brandSlug: brand.brandSlug,
        logo: brand.logo,
      },

      metadata: {
        updatedBy: req.user?.userId || null,
      },

      req,
    }).catch(console.error);

    await sendNotification({
      userId: ADMIN_USER_ID,
      title: 'Brand Updated',
      message: `The brand "${brand.brandName}" has been updated.`,
    });

    res.json({
      message: 'Brand updated successfully.',
      brand,
    });
  } catch (error) {
    res.status(error.status || 500).json({
      message: error.message,
    });
  }
};

const deleteBrand = async (req, res) => {
  try {
    const brand = await Brand.findByPk(req.params.id);

    if (!brand) {
      return res.status(404).json({
        message: 'Brand not found',
      });
    }

    await sendNotification({
      userId: ADMIN_USER_ID,
      title: 'Brand Deleted',
      message: `The brand "${brand.brandName}" with slug "${brand.brandSlug}" has been deleted.`,
    });

    // Activity Log
    logActivity({
      userId: req.user?.userId || null,

      contextTag: ActivityLog.CONTEXT_TAGS.CATALOG,
      subContext: ActivityLog.SUB_CONTEXTS.BRAND,

      action: 'BRAND_DELETED',

      entityId: brand.brandId,
      entityName: brand.brandName,

      description: `Brand "${brand.brandName}" was deleted`,

      oldValues: {
        brandId: brand.brandId,
        brandName: brand.brandName,
        brandSlug: brand.brandSlug,
        logo: brand.logo,
      },

      metadata: {
        deletedBy: req.user?.userId || null,
      },

      req,
    }).catch(console.error);

    await brand.destroy();

    res.status(204).send();
  } catch (error) {
    res.status(500).json({
      error: error.message,
    });
  }
};

module.exports = {
  createBrand,
  getBrands,
  getBrandById,
  updateBrand,
  deleteBrand,
  getTotalProductOfBrand,
};
