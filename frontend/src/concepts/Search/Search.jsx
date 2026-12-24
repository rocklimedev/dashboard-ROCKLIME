import Loader from '../../components/Common/Loader';
import './Search.styles.css';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Empty, Avatar, List, Tag, Typography, Result, Button } from 'antd';
import { toast } from 'sonner';
import {
  ReloadOutlined,
  UserOutlined,
  ShoppingCartOutlined,
  FileTextOutlined,
  TagsOutlined,
  ShopOutlined,
  SearchOutlined,
  TeamOutlined,
} from '../../components/Common/AppIcons.js';
import PageHeader from '../../components/Common/PageHeader';
import ListPagination from '../../components/Common/ListPagination';

// API Hooks
import { useSearchAllQuery } from '../../api/searchApi';
import { useAddProductToCartMutation } from '../../api/cartApi';
import { useGetProfileQuery } from '../../api/userApi';
import { searchProductSummary } from '../../utils/searchProductSummary';

const { Text } = Typography;

const SearchPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryFromUrl = searchParams.get('q') || '';

  const currentPage = Number(searchParams.get('page')) || 1;

  // ==================== CART FUNCTIONALITY ====================
  const { data: user } = useGetProfileQuery();
  const userId = user?.user?.userId;
  const [addToCart, { isLoading: isCartLoadingGlobal }] = useAddProductToCartMutation();
  const [cartLoadingStates, setCartLoadingStates] = useState({});

  // Fetch results based on URL query parameter
  const {
    data: searchResponse,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useSearchAllQuery(
    {
      query: queryFromUrl.trim(),
      page: currentPage,
      limit: 20,
    },
    { skip: !queryFromUrl.trim() },
  );

  const results = searchResponse?.data || {};
  const meta = searchResponse?.meta || {};

  const resultGroups = Object.entries(results).filter(([, group]) => group?.items?.length > 0);

  const hasResults = resultGroups.length > 0;

  const handlePageChange = (page) => {
    setSearchParams({
      q: queryFromUrl,
      page: page.toString(),
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Add to Cart Handler
  const handleAddToCart = async (e, product) => {
    e.preventDefault();
    e.stopPropagation();

    if (!userId) {
      return toast.error('Please login first');
    }
    if (!product?.productId) {
      return toast.error('Invalid product');
    }

    const productKey = product.productId;
    setCartLoadingStates((prev) => ({ ...prev, [productKey]: true }));

    try {
      await addToCart({
        userId,
        productId: product.productId,
        quantity: 1,
      }).unwrap();

      toast.success(`Added ${product.name || 'product'} to cart successfully!`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to add to cart');
    } finally {
      setCartLoadingStates((prev) => ({ ...prev, [productKey]: false }));
    }
  };

  const highlight = (text, term) => {
    if (!term?.trim() || typeof text !== 'string') return text || '';
    try {
      const regex = new RegExp(`(${term.trim()})`, 'gi');
      return text.split(regex).map((part, i) =>
        regex.test(part) ? (
          <mark className="search-match" key={i}>
            {part}
          </mark>
        ) : (
          part
        ),
      );
    } catch {
      return text;
    }
  };

  const getIcon = (modelName, item) => {
    const commonProps = { size: 40 };

    switch (modelName.toLowerCase()) {
      case 'user':
      case 'customer':
        return item.photo_thumbnail || item.photo ? (
          <Avatar src={item.photo_thumbnail || item.photo} {...commonProps} />
        ) : (
          <Avatar icon={<UserOutlined />} {...commonProps} />
        );

      case 'product': {
        let productImage = null;
        if (Array.isArray(item.images) && item.images.length > 0) {
          productImage = item.images[0];
        } else if (typeof item.images === 'string' && item.images.trim()) {
          try {
            const parsed = JSON.parse(item.images);
            productImage = Array.isArray(parsed) && parsed.length > 0 ? parsed[0] : null;
          } catch {
            productImage = null;
          }
        }

        return productImage ? (
          <Avatar
            src={productImage}
            shape="square"
            {...commonProps}
            style={{ objectFit: 'cover' }}
          />
        ) : (
          <Avatar shape="square" icon={<ShoppingCartOutlined />} {...commonProps} />
        );
      }

      case 'purchaseorder':
        return (
          <Avatar
            icon={<FileTextOutlined />}
            {...commonProps}
            style={{ backgroundColor: '#722ed1' }}
          />
        );

      case 'order':
      case 'invoice':
      case 'quotation':
        return <Avatar icon={<FileTextOutlined />} {...commonProps} />;

      case 'brand':
        return <Avatar icon={<ShopOutlined />} {...commonProps} />;

      case 'category':
        return <Avatar icon={<TagsOutlined />} {...commonProps} />;

      case 'vendor':
      case 'team':
      case 'company':
        return <Avatar icon={<TeamOutlined />} {...commonProps} />;

      default:
        return <Avatar icon={<SearchOutlined />} {...commonProps} />;
    }
  };

  const getSubtitle = (model, item) => {
    switch (model.toLowerCase()) {
      case 'user':
      case 'customer':
        return item.email || item.mobileNumber || null;
      case 'product':
        return searchProductSummary(item);
      case 'order':
        return item.status ? `Status: ${item.status}` : null;
      case 'quotation':
        return item.reference_number || (item.finalAmount && `₹${item.finalAmount}`);
      case 'purchaseorder':
        return item.status
          ? `Status: ${item.status}`
          : item.totalAmount
            ? `₹${item.totalAmount}`
            : null;
      case 'category':
        return item.parentCategoryId ? 'Sub Category' : 'Main Category';
      default:
        return null;
    }
  };

  const getLinkProps = (model, item) => {
    const map = {
      user: {
        to: `/u/${item.userId || item.id}`,
        title: item.name || item.username || 'User',
      },
      customer: {
        to: `/customer/${item.customerId || item.id}`,
        title: item.name || 'Customer',
      },
      product: {
        to: `/product/${item.productId || item.id}`,
        title: item.name || 'Product',
      },
      order: {
        to: `/order/${item.id || item.orderId}`,
        title: `Order #${item.orderNo || item.id}`,
      },
      quotation: {
        to: `/quotation/${item.quotationId || item.id}`,
        title: item.document_title || `Quotation #${item.reference_number}`,
      },
      brand: { to: `/store/${item.id}`, title: item.brandName || 'Brand' },
      category: {
        to: `/inventory/categories-keywords?category=${item.categoryId || item.id}`,
        title: item.name || 'Category',
      },
      vendor: {
        to: `/vendors/${item.id || item.vendorId}`,
        title: item.vendorName || 'Vendor',
      },
      purchaseorder: {
        to: `/purchase-order/${item.id || item.poNumber}`,
        title: `PO #${item.poNumber}`,
      },
    };

    const key = model.toLowerCase();
    return map[key] || { to: '#', title: 'Item' };
  };

  const query = queryFromUrl.trim();
  const labels = { purchaseorder: 'Purchase orders', category: 'Categories' };
  return (
    <div className="page-wrapper">
      <div className="content search-workspace">
        <PageHeader
          title="Search results"
          subtitle={query ? 'Results for “' + query + '”' : 'Search across your workspaces'}
          extra={
            query && (
              <Button icon={<ReloadOutlined />} onClick={refetch} loading={isFetching}>
                Refresh
              </Button>
            )
          }
        />
        {!query ? (
          <Empty
            className="search-state"
            description="Use the header search to find products, people and documents."
          />
        ) : isError ? (
          <Result
            status="error"
            title="Search failed"
            extra={
              <Button type="primary" icon={<ReloadOutlined />} onClick={refetch}>
                Retry search
              </Button>
            }
          />
        ) : isLoading || isFetching ? (
          <div className="search-state">
            <Loader size="large" tip="Searching across all modules..." />
          </div>
        ) : !hasResults ? (
          <Empty
            className="search-state"
            description="No matches. Try another name, code or reference."
          />
        ) : (
          <>
            {resultGroups.map(([modelName, group]) => (
              <section className="card mb-3" key={modelName}>
                <div className="card-body">
                  <h5 className="search-group-title">
                    {labels[modelName.toLowerCase()] || modelName + 's'}
                    <Tag>{group.total ?? group.items.length}</Tag>
                  </h5>
                  <List
                    dataSource={group.items}
                    renderItem={(item) => {
                      const { to, title } = getLinkProps(modelName, item);
                      const subtitle = getSubtitle(modelName, item);
                      return (
                        <List.Item>
                          <List.Item.Meta
                            avatar={getIcon(modelName, item)}
                            title={<Link to={to}>{highlight(title, query)}</Link>}
                            description={
                              subtitle && <Text type="secondary">{highlight(subtitle, query)}</Text>
                            }
                          />
                          {modelName.toLowerCase() === 'product' && (
                            <Button
                              type="primary"
                              ghost
                              icon={<ShoppingCartOutlined />}
                              loading={cartLoadingStates[item.productId]}
                              disabled={isCartLoadingGlobal}
                              onClick={(e) => handleAddToCart(e, item)}
                            >
                              Add to cart
                            </Button>
                          )}
                        </List.Item>
                      );
                    }}
                  />
                </div>
              </section>
            ))}
            {meta.totalPages > 1 && (
              <ListPagination
                current={currentPage}
                total={meta.totalResults || 0}
                pageSize={20}
                onChange={handlePageChange}
                itemLabel="results"
                showQuickJumper
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default SearchPage;
