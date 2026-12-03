import ListToolbar from '../../components/Common/ListToolbar';
import ListPagination from '../../components/Common/ListPagination';
import './BrandsList.styles.css';
import React, { useState, useMemo } from 'react';
import { EyeOutlined, EditOutlined, DeleteOutlined, MoreOutlined } from '@ant-design/icons';
import Avatar from 'react-avatar';
import { useGetAllBrandsQuery, useDeleteBrandMutation } from '../../api/brandsApi';
import {
  useGetBrandParentCategoriesQuery,
  useDeleteBrandParentCategoryMutation,
} from '../../api/brandParentCategoryApi';
import { useGetAllProductMetaQuery, useDeleteProductMetaMutation } from '../../api/productMetaApi';
import { useGetVendorsQuery, useDeleteVendorMutation } from '../../api/vendorApi';

import { Alert, Dropdown, Menu, Button, Spin, Tooltip, Tabs } from 'antd';
import { toast } from 'sonner';

import DeleteModal from '../../components/Common/DeleteModal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import PageHeader from '../../components/Common/PageHeader';
import useCan from '../../utils/useCan';

// Modals
import BrandFormModal from '../../components/Brands/BrandFormModal';
import BrandParentCategoryFormModal from '../../components/Brands/BrandParentCategoryFormModal';
import ProductMetaFormModal from '../../components/modals/ProductMetaModal';
import AddVendorModal from '../../components/POS-NEW/AddVendorModal';

const { TabPane } = Tabs;

const BrandList = ({ vendorsOnly = false }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const can = useCan();
  const canDeleteVendor = can('vendors', 'delete');

  const currentTab = vendorsOnly ? 'vendors' : searchParams.get('tab') || 'brands';

  const [searchTerm, setSearchTerm] = useState('');
  const [activeBrandTab, setActiveBrandTab] = useState('All');
  const itemsPerPage = 20;
  const [brandPaging, setBrandPaging] = useState({ filterKey: '', page: 1 });

  // Modal States
  const [brandModalVisible, setBrandModalVisible] = useState(false);
  const [editingBrand, setEditingBrand] = useState(null);

  const [categoryModalVisible, setCategoryModalVisible] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);

  const [metaModalVisible, setMetaModalVisible] = useState(false);
  const [editingMeta, setEditingMeta] = useState(null);

  const [vendorModalVisible, setVendorModalVisible] = useState(false);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteType, setDeleteType] = useState(null);
  const [deleteId, setDeleteId] = useState(null);

  // Queries
  const { data: brandsData, refetch: refetchBrands } = useGetAllBrandsQuery(undefined, {
    skip: vendorsOnly,
  });
  const {
    data: categoriesData,
    refetch: refetchCategories,
    isFetching: categoriesLoading,
    error: categoriesError,
  } = useGetBrandParentCategoriesQuery(undefined, { skip: vendorsOnly });
  const { data: metaData, refetch: refetchMeta } = useGetAllProductMetaQuery(undefined, {
    skip: vendorsOnly,
  });
  const {
    data: vendorsData,
    refetch: refetchVendors,
    isLoading: vendorsLoading,
    error: vendorsError,
  } = useGetVendorsQuery();

  const allBrands = useMemo(() => brandsData?.brands || brandsData || [], [brandsData]);
  const brandParentCategories = useMemo(() => categoriesData || [], [categoriesData]);
  const allMetaFields = useMemo(() => metaData || [], [metaData]);
  const allVendors = useMemo(() => vendorsData || [], [vendorsData]);

  // Mutations
  const [deleteBrand, { isLoading: isDeletingBrand }] = useDeleteBrandMutation();
  const [deleteBrandParentCategory, { isLoading: isDeletingCategory }] =
    useDeleteBrandParentCategoryMutation();
  const [deleteProductMeta, { isLoading: isDeletingMeta }] = useDeleteProductMetaMutation();
  const [deleteVendor, { isLoading: isDeletingVendor }] = useDeleteVendorMutation();

  // ==================== GROUPED BRANDS (Using your API structure) ====================
  const groupedBrands = useMemo(() => {
    const groups = { All: [...allBrands] };

    brandParentCategories.forEach((category) => {
      if (category.brands && Array.isArray(category.brands)) {
        // Extract brand object from the relation
        groups[category.name] = category.brands.map((item) => item.brand || item).filter(Boolean);
      } else {
        groups[category.name] = [];
      }
    });

    return groups;
  }, [allBrands, brandParentCategories]);

  // Filtered Data
  const filteredBrands = useMemo(() => {
    let result = groupedBrands[activeBrandTab] || [];

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      result = result.filter((brand) =>
        [brand.brandName, brand.brandSlug]
          .filter(Boolean)
          .some((field) => field.toString().toLowerCase().includes(term)),
      );
    }
    return result;
  }, [groupedBrands, activeBrandTab, searchTerm]);

  const brandFilterKey = JSON.stringify([currentTab, activeBrandTab, searchTerm]);
  const currentBrandPage =
    brandPaging.filterKey === brandFilterKey
      ? Math.min(brandPaging.page, Math.max(1, Math.ceil(filteredBrands.length / itemsPerPage)))
      : 1;
  const visibleBrands = filteredBrands.slice(
    (currentBrandPage - 1) * itemsPerPage,
    currentBrandPage * itemsPerPage,
  );

  const filteredCategories = useMemo(() => {
    if (!searchTerm.trim()) return brandParentCategories;
    const term = searchTerm.toLowerCase();
    return brandParentCategories.filter((cat) =>
      [cat.name, cat.slug].some((field) => field?.toString().toLowerCase().includes(term)),
    );
  }, [brandParentCategories, searchTerm]);

  const filteredMeta = useMemo(() => {
    if (!searchTerm.trim()) return allMetaFields;
    const term = searchTerm.toLowerCase();
    return allMetaFields.filter((meta) =>
      [meta.title, meta.slug, meta.fieldType, meta.unit]
        .filter(Boolean)
        .some((field) => field.toString().toLowerCase().includes(term)),
    );
  }, [allMetaFields, searchTerm]);

  const filteredVendors = useMemo(() => {
    if (!searchTerm.trim()) return allVendors;
    const term = searchTerm.toLowerCase();
    return allVendors.filter((vendor) =>
      [vendor.vendorName, vendor.vendorId]
        .filter(Boolean)
        .some((field) => field.toString().toLowerCase().includes(term)),
    );
  }, [allVendors, searchTerm]);

  const activeMainTab =
    currentTab === 'categories'
      ? 'categories'
      : currentTab === 'meta'
        ? 'meta'
        : currentTab === 'vendors'
          ? 'vendors'
          : 'brands';

  // Handlers
  const handleTabChange = (key) => {
    setSearchParams({ tab: key });
    if (key !== activeMainTab) setSearchTerm('');
  };

  const openBrandModal = (brand = null) => {
    setEditingBrand(brand);
    setBrandModalVisible(true);
  };

  const openCategoryModal = (category = null) => {
    setEditingCategory(category);
    setCategoryModalVisible(true);
  };

  const openMetaModal = (meta = null) => {
    setEditingMeta(meta);
    setMetaModalVisible(true);
  };

  const openVendorModal = () => setVendorModalVisible(true);

  const openDeleteModal = (type, id) => {
    setDeleteType(type);
    setDeleteId(id);
    setShowDeleteModal(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteId) return;

    try {
      if (deleteType === 'brand') {
        await deleteBrand(deleteId).unwrap();
        toast.success('Brand deleted successfully');
        refetchBrands();
      } else if (deleteType === 'category') {
        await deleteBrandParentCategory(deleteId).unwrap();
        toast.success('Brand Category deleted successfully');
        refetchCategories();
      } else if (deleteType === 'meta') {
        await deleteProductMeta(deleteId).unwrap();
        toast.success('Meta field deleted successfully');
        refetchMeta();
      } else if (deleteType === 'vendor') {
        await deleteVendor(deleteId).unwrap();
        toast.success('Vendor deleted successfully');
        refetchVendors();
      }
    } catch (err) {
      toast.error(`Failed to delete ${deleteType}`);
    } finally {
      setShowDeleteModal(false);
      setDeleteId(null);
      setDeleteType(null);
    }
  };

  const handleModalSuccess = () => {
    if (activeMainTab === 'brands') {
      refetchBrands();
      refetchCategories();
    } else if (activeMainTab === 'categories') refetchCategories();
    else if (activeMainTab === 'meta') refetchMeta();
    else if (activeMainTab === 'vendors') refetchVendors();
  };

  const handleViewBrand = (brand) => navigate(`/store/${brand.id}`);
  const handleEditBrand = (brand) => openBrandModal(brand);

  const handleViewCategory = (category) => navigate(`/category-selector/${category.id}`);

  const handleEditCategory = (category) => openCategoryModal(category);

  return (
    <div className="page-wrapper">
      <div className="content">
        <PageHeader
          title={vendorsOnly ? 'Vendor list' : 'Brands & Meta Management'}
          subtitle={vendorsOnly ? undefined : 'Manage Brands, Categories, Meta Fields and Vendors'}
          addLabel={vendorsOnly ? 'Add vendor' : undefined}
          onAdd={
            vendorsOnly
              ? can('vendors', 'write')
                ? openVendorModal
                : undefined
              : () =>
                  activeMainTab === 'brands'
                    ? openBrandModal()
                    : activeMainTab === 'categories'
                      ? openCategoryModal()
                      : activeMainTab === 'meta'
                        ? openMetaModal()
                        : openVendorModal()
          }
        />

        <div className="card-body">
          {/* Main Tabs */}
          {!vendorsOnly && (
            <Tabs activeKey={activeMainTab} onChange={handleTabChange} className="mb-4">
              <TabPane tab="Brands" key="brands" />
              <TabPane tab="Brand Categories" key="categories" />
              <TabPane tab="Meta Fields" key="meta" />
              <TabPane tab="Vendors" key="vendors" />
            </Tabs>
          )}

          {/* Search & Brand Sub-tabs */}
          <ListToolbar
            onClear={() => {
              setSearchTerm('');
              setActiveBrandTab('All');
              setBrandPaging({ filterKey: '', page: 1 });
            }}
            exportTitle={
              activeMainTab === 'brands'
                ? 'Brands'
                : activeMainTab === 'categories'
                  ? 'Brand categories'
                  : activeMainTab === 'meta'
                    ? 'Meta fields'
                    : 'Vendors'
            }
            exportData={
              activeMainTab === 'brands'
                ? visibleBrands.map((b) => ({ Name: b.brandName, Slug: b.brandSlug }))
                : activeMainTab === 'categories'
                  ? filteredCategories.map((c) => ({ Name: c.name, Slug: c.slug }))
                  : activeMainTab === 'meta'
                    ? filteredMeta.map((m) => ({ Title: m.title, Slug: m.slug, Type: m.fieldType }))
                    : filteredVendors.map((v) => ({ Name: v.vendorName, ID: v.id }))
            }
            search={{
              placeholder:
                activeMainTab === 'brands'
                  ? 'Search by brand name or slug...'
                  : activeMainTab === 'categories'
                    ? 'Search categories...'
                    : activeMainTab === 'meta'
                      ? 'Search meta fields by title, slug or type...'
                      : 'Search vendors by name or ID...',
              allowClear: true,
              value: searchTerm,
              onChange: (e) => setSearchTerm(e.target.value),
            }}
            filters={[
              ...(activeMainTab === 'brands'
                ? [
                    {
                      key: 'category',
                      type: 'custom',
                      content: (
                        <div className="btn-group flex-wrap">
                          {['All', ...brandParentCategories.map((c) => c.name)].map((tab) => (
                            <button
                              key={tab}
                              className={`btn btn-sm ${
                                activeBrandTab === tab ? 'btn-primary' : 'btn-outline-secondary'
                              }`}
                              onClick={() => setActiveBrandTab(tab)}
                            >
                              {tab} ({groupedBrands[tab]?.length || 0})
                            </button>
                          ))}
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
          />

          {/* ==================== BRANDS TABLE ==================== */}
          {activeMainTab === 'brands' && (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead className="table-light">
                  <tr>
                    <th className="fv2-brandslist-5a12f466f2">Logo</th>
                    <th>Brand Name</th>
                    <th>Slug</th>
                    <th>Parent Categories</th>
                    <th className="fv2-brandslist-a3fd59d07c">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleBrands.map((brand) => (
                    <tr key={brand.id}>
                      <td>
                        <Avatar src={brand.logo} name={brand.brandName || ''} size="40" round />
                      </td>
                      <td>
                        <a
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            handleViewBrand(brand);
                          }}
                          className="text-primary fw-medium"
                        >
                          {brand.brandName}
                        </a>
                      </td>
                      <td className="text-muted">{brand.brandSlug}</td>
                      <td>
                        <span className="badge bg-light text-dark">
                          {brandParentCategories
                            .filter((cat) =>
                              cat.brands?.some((b) => (b.brand || b).id === brand.id),
                            )
                            .map((cat) => cat.name)
                            .join(', ') || '—'}
                        </span>
                        <Button type="link" size="small" onClick={() => handleEditBrand(brand)}>
                          Edit categories
                        </Button>
                      </td>
                      <td>
                        <Tooltip title="Edit">
                          <EditOutlined
                            className="me-3 text-primary fv2-brandslist-ccafe187b9"

                            onClick={() => handleEditBrand(brand)}
                          />
                        </Tooltip>
                        <Dropdown
                          overlay={
                            <Menu>
                              <Menu.Item onClick={() => handleViewBrand(brand)}>
                                <EyeOutlined /> View
                              </Menu.Item>
                              <Menu.Item danger onClick={() => openDeleteModal('brand', brand.id)}>
                                <DeleteOutlined /> Delete
                              </Menu.Item>
                            </Menu>
                          }
                          trigger={['click']}
                        >
                          <Button
                            type="text"
                            icon={<MoreOutlined className="fv2-brandslist-463c41f88b" />}
                          />
                        </Dropdown>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ==================== CATEGORIES TABLE ==================== */}
          {activeMainTab === 'categories' && (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead className="table-light">
                  <tr>
                    <th>Name</th>
                    <th>Slug</th>
                    <th>Attached Brands</th>
                    <th className="fv2-brandslist-a3fd59d07c">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCategories.map((category) => (
                    <tr key={category.id}>
                      <td>
                        <strong>{category.name}</strong>
                      </td>
                      <td className="text-muted">{category.slug}</td>
                      <td>
                        <span className="badge bg-primary">
                          {category.brands?.length || 0} Brands
                        </span>
                      </td>
                      <td>
                        <Tooltip title="Edit">
                          <EditOutlined
                            className="me-3 text-primary fv2-brandslist-ccafe187b9"

                            onClick={() => handleEditCategory(category)}
                          />
                        </Tooltip>
                        <Dropdown
                          overlay={
                            <Menu>
                              <Menu.Item onClick={() => handleViewCategory(category)}>
                                <EyeOutlined /> View Details
                              </Menu.Item>
                              <Menu.Item
                                danger
                                onClick={() => openDeleteModal('category', category.id)}
                              >
                                <DeleteOutlined /> Delete
                              </Menu.Item>
                            </Menu>
                          }
                          trigger={['click']}
                        >
                          <Button
                            type="text"
                            icon={<MoreOutlined className="fv2-brandslist-463c41f88b" />}
                          />
                        </Dropdown>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ==================== META FIELDS TABLE ==================== */}
          {activeMainTab === 'meta' && (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead className="table-light">
                  <tr>
                    <th>Title</th>
                    <th>Slug</th>
                    <th>Field Type</th>
                    <th>Unit</th>
                    <th className="fv2-brandslist-a3fd59d07c">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMeta.map((meta) => (
                    <tr key={meta.id}>
                      <td>
                        <strong>{meta.title}</strong>
                      </td>
                      <td className="text-muted">{meta.slug || '—'}</td>
                      <td>
                        <span className="badge bg-info">{meta.fieldType}</span>
                      </td>
                      <td>{meta.unit || '—'}</td>
                      <td>
                        <Tooltip title="Edit">
                          <EditOutlined
                            className="me-3 text-primary fv2-brandslist-ccafe187b9"

                            onClick={() => openMetaModal(meta)}
                          />
                        </Tooltip>
                        <Dropdown
                          overlay={
                            <Menu>
                              <Menu.Item danger onClick={() => openDeleteModal('meta', meta.id)}>
                                <DeleteOutlined /> Delete
                              </Menu.Item>
                            </Menu>
                          }
                          trigger={['click']}
                        >
                          <Button
                            type="text"
                            icon={<MoreOutlined className="fv2-brandslist-463c41f88b" />}
                          />
                        </Dropdown>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ==================== VENDORS TABLE ==================== */}
          {activeMainTab === 'vendors' && (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead className="table-light">
                  <tr>
                    <th>Vendor ID</th>
                    <th>Vendor Name</th>
                    <th>Associated Brand</th>
                    {canDeleteVendor && <th className="fv2-brandslist-a3fd59d07c">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredVendors.length === 0 && (
                    <tr>
                      <td colSpan={canDeleteVendor ? 4 : 3}>
                        {vendorsLoading ? (
                          <Spin size="small" />
                        ) : vendorsError ? (
                          <Alert type="error" showIcon message="Could not load vendors" />
                        ) : (
                          'No vendors found'
                        )}
                      </td>
                    </tr>
                  )}
                  {filteredVendors.map((vendor) => (
                    <tr key={vendor.id}>
                      <td className="text-muted">{vendor.vendorId || '—'}</td>
                      <td>
                        <strong>{vendor.vendorName}</strong>
                      </td>
                      <td>
                        {vendor.brandName || vendor.brandSlug ? (
                          <span className="badge bg-light">
                            {vendor.brandName} ({vendor.brandSlug})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      {canDeleteVendor && (
                        <td>
                          <Dropdown
                            overlay={
                              <Menu>
                                <Menu.Item
                                  danger
                                  onClick={() => openDeleteModal('vendor', vendor.id)}
                                >
                                  <DeleteOutlined /> Delete
                                </Menu.Item>
                              </Menu>
                            }
                            trigger={['click']}
                          >
                            <Button
                              type="text"
                              icon={<MoreOutlined className="fv2-brandslist-463c41f88b" />}
                            />
                          </Dropdown>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination for Brands */}
          {activeMainTab === 'brands' && filteredBrands.length > 0 && (
            <ListPagination
              itemLabel="brands"
              current={currentBrandPage}
              pageSize={itemsPerPage}
              total={filteredBrands.length}
              onChange={(page) => setBrandPaging({ filterKey: brandFilterKey, page })}
              showSizeChanger={false}
            />
          )}
        </div>

        {/* Modals */}
        <BrandFormModal
          visible={brandModalVisible}
          onCancel={() => {
            setBrandModalVisible(false);
            setEditingBrand(null);
          }}
          editingBrand={editingBrand}
          parentCategories={brandParentCategories}
          categoriesLoading={categoriesLoading}
          categoriesError={categoriesError}
          onSuccess={handleModalSuccess}
        />

        <BrandParentCategoryFormModal
          visible={categoryModalVisible}
          onCancel={() => {
            setCategoryModalVisible(false);
            setEditingCategory(null);
          }}
          editingCategory={editingCategory}
          onSuccess={handleModalSuccess}
        />

        <ProductMetaFormModal
          visible={metaModalVisible}
          onCancel={() => {
            setMetaModalVisible(false);
            setEditingMeta(null);
          }}
          editingMeta={editingMeta}
          onSuccess={handleModalSuccess}
        />

        <AddVendorModal
          show={vendorModalVisible}
          onClose={() => {
            setVendorModalVisible(false);
            refetchVendors();
          }}
        />

        <DeleteModal
          isVisible={showDeleteModal}
          onCancel={() => {
            setShowDeleteModal(false);
            setDeleteId(null);
            setDeleteType(null);
          }}
          onConfirm={handleConfirmDelete}
          itemType={
            deleteType === 'brand'
              ? 'Brand'
              : deleteType === 'category'
                ? 'Brand Category'
                : deleteType === 'meta'
                  ? 'Meta Field'
                  : 'Vendor'
          }
          isLoading={
            deleteType === 'brand'
              ? isDeletingBrand
              : deleteType === 'category'
                ? isDeletingCategory
                : deleteType === 'meta'
                  ? isDeletingMeta
                  : isDeletingVendor
          }
        />
      </div>
    </div>
  );
};

export default BrandList;
