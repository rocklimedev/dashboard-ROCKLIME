const express = require('express');
const multer = require('multer');
const {
  createBrand,
  getBrandById,
  getBrands,
  updateBrand,
  deleteBrand,
  getTotalProductOfBrand,
} = require('./brand.controller');
const router = express.Router();
const { auth } = require('../../middleware/auth');
const { guardModule } = require('../../middleware/permission');
router.use(auth);
router.use(guardModule('brands'));

const uploadLogo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 3 },
}).single('logo');

const parseBrandUpload = (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  uploadLogo(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        message: error.code === 'LIMIT_FILE_SIZE' ? 'Logo must be 5 MB or smaller.' : 'Upload one logo image.',
      });
    }
    if (req.body.parentCategoryIds !== undefined) {
      try {
        req.body.parentCategoryIds = JSON.parse(req.body.parentCategoryIds);
      } catch {
        return res.status(400).json({ message: 'Select valid parent categories.' });
      }
    }
    return next();
  });
};

// Only Admin and SuperAdmin can create a brand
router.post('/add', parseBrandUpload, createBrand);

// All roles can view brands
router.get('/', getBrands);

// All roles can view a specific brand
router.get('/:id', getBrandById);

// Only Admin and Sales can edit a brand
router.put('/:id', parseBrandUpload, updateBrand);

// Only SuperAdmin can delete a brand
router.delete('/:id', deleteBrand);
router.get('/:brandId/total-products', getTotalProductOfBrand);
module.exports = router;
