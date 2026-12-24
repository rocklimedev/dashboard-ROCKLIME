import Loader from '../Common/Loader';
import ModalShell from '../Common/ModalShell';
import './HistoryModal.styles.css';
import React, { useState, useEffect, useMemo } from 'react';
import { Table, Empty, Alert, Tag, Typography, Button, Space } from 'antd';
import { toast } from 'sonner';
import { FileExcelOutlined, FilePdfOutlined, EyeOutlined } from '../Common/AppIcons.js';
import { useNavigate } from 'react-router-dom';
import { useGetHistoryByProductIdQuery } from '../../api/productApi';
import { useGetAllUsersQuery } from '../../api/userApi';
import dayjs from 'dayjs';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const { Text } = Typography;

const HistoryModalAntD = ({ open, onCancel, product }) => {
  const navigate = useNavigate();

  const { data: usersData } = useGetAllUsersQuery();
  const [userMap, setUserMap] = useState({});

  const {
    data: response,
    error,
    isLoading,
  } = useGetHistoryByProductIdQuery(product?.productId, {
    skip: !product?.productId || !open,
  });

  useEffect(() => {
    if (usersData?.users) {
      const map = {};

      usersData.users.forEach((user) => {
        map[user.userId] = user.name || user.username || 'Unknown User';
      });

      setUserMap(map);
    }
  }, [usersData]);

  const dataSource = response?.history || [];

  const previewData = useMemo(() => {
    return [...dataSource]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)) // ← Changed
      .slice(0, 10);
  }, [dataSource]);
  const exportToExcel = () => {
    if (!dataSource.length) {
      return toast.warning('No data to export');
    }

    const worksheetData = dataSource.map((item) => ({
      Date: dayjs(item.createdAt).format('DD MMM YYYY HH:mm'),
      Action: item.action === 'add-stock' ? 'Stock In' : 'Stock Out',
      Change: item.change > 0 ? `+${item.change}` : item.change,
      'Qty After': item.quantityAfter,
      'Order No': item.orderNo || '-',
      User: item.userId ? userMap[item.userId] || 'Unknown' : 'System',
      Note: item.message || '-',
    }));

    const ws = XLSX.utils.json_to_sheet(worksheetData);

    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, 'Stock History');

    ws['!cols'] = [
      { wch: 18 },
      { wch: 12 },
      { wch: 10 },
      { wch: 10 },
      { wch: 15 },
      { wch: 15 },
      { wch: 30 },
    ];

    XLSX.writeFile(
      wb,
      `${product?.name || 'Product'}_Stock_History_${dayjs().format('YYYY-MM-DD')}.xlsx`,
    );

    toast.success('Excel report downloaded');
  };

  const exportToPDF = () => {
    if (!dataSource.length) {
      return toast.warning('No data to export');
    }

    const doc = new jsPDF('landscape', 'mm', 'a4');

    const head = [['Date', 'Action', 'Change', 'Qty After', 'Order No', 'User', 'Note']];

    const body = dataSource.map((item) => [
      dayjs(item.createdAt).format('DD MMM YYYY HH:mm'),
      item.action === 'add-stock' ? 'Stock In' : 'Stock Out',
      item.change > 0 ? `+${item.change}` : item.change,
      item.quantityAfter,
      item.orderNo || '-',
      item.userId ? userMap[item.userId] || 'Unknown' : 'System',
      item.message || '-',
    ]);

    doc.setFontSize(16);

    doc.text(`Stock History Report - ${product?.name || 'Product'}`, 14, 15);

    doc.setFontSize(10);

    doc.text(`Generated On: ${dayjs().format('DD MMM YYYY HH:mm')}`, 14, 22);

    autoTable(doc, {
      head,
      body,
      startY: 30,
      theme: 'grid',
      styles: {
        fontSize: 8,
      },
    });

    doc.save(`${product?.name || 'Product'}_Stock_History.pdf`);

    toast.success('PDF report downloaded');
  };

  const columns = useMemo(
    () => [
      {
        title: 'Date & Time',
        dataIndex: 'timestamp', // ← Changed
        key: 'date',
        width: 180,
        render: (timestamp) => dayjs(timestamp).format('DD MMM YYYY, HH:mm'),
      },
      {
        title: 'Action',
        dataIndex: 'action',
        key: 'action',
        width: 130,
        render: (action) => {
          const colorMap = {
            'add-stock': 'green',
            'remove-stock': 'red',
            sale: 'volcano',
            return: 'blue',
            adjustment: 'orange',
            correction: 'purple',
          };

          const labelMap = {
            'add-stock': 'Stock In',
            'remove-stock': 'Stock Out',
            sale: 'Sale',
            return: 'Return',
            adjustment: 'Adjustment',
            correction: 'Correction',
          };

          return <Tag color={colorMap[action] || 'default'}>{labelMap[action] || action}</Tag>;
        },
      },
      {
        title: 'Change',
        dataIndex: 'change',
        width: 100,
        align: 'center',
        render: (change) => (
          <Text
            strong
            style={{
              color: change > 0 ? '#52c41a' : '#f5222d',
            }}
          >
            {change > 0 ? `+${change}` : change}
          </Text>
        ),
      },
      {
        title: 'Qty After',
        dataIndex: 'quantityAfter',
        width: 100,
        align: 'center',
      },
      {
        title: 'Order No',
        dataIndex: 'orderNo',
        width: 130,
        render: (orderNo) =>
          orderNo ? <Text code>{orderNo}</Text> : <Text type="secondary">-</Text>,
      },
      {
        title: 'User',
        dataIndex: 'userId',
        render: (userId) => (userId ? userMap[userId] || 'Unknown User' : 'System'),
      },
      {
        title: 'Note',
        dataIndex: 'message',
        render: (msg) => msg || <Text type="secondary">—</Text>,
      },
    ],
    [userMap],
  );

  return (
    <ModalShell
      open={open}
      onCancel={onCancel}
      footer={null}
      width={1100}
      title={
        <div className="fv2-historymodal-462c8f5a94">
          {' '}
          <div>
            {' '}
            <strong>Stock History </strong> — {product?.name}{' '}
          </div>
          {dataSource.length > 0 && (
            <Space>
              <Button icon={<FileExcelOutlined />} onClick={exportToExcel}>
                Excel
              </Button>

              <Button icon={<FilePdfOutlined />} onClick={exportToPDF}>
                PDF
              </Button>
            </Space>
          )}
        </div>
      }
    >
      {isLoading && (
        <div className="fv2-historymodal-6e0e70c6ba">
          <Loader size="large" />
        </div>
      )}

      {error && <Alert type="error" showIcon message="Failed to load history" />}

      {!isLoading && !error && dataSource.length === 0 && (
        <Empty description="No stock movements recorded yet" />
      )}

      {!isLoading && !error && dataSource.length > 0 && (
        <>
          <Table
            columns={columns}
            dataSource={previewData}
            rowKey="id"
            pagination={false}
            scroll={{ x: 1000 }}
            bordered
          />

          {dataSource.length > 10 && (
            <div className="fv2-historymodal-e797475589">
              <Button
                type="primary"
                icon={<EyeOutlined />}
                onClick={() => {
                  onCancel();

                  navigate(`/product/${product?.productId}/inventory`, {
                    state: {
                      product,
                    },
                  });
                }}
              >
                View All ({dataSource.length})
              </Button>
            </div>
          )}
        </>
      )}
    </ModalShell>
  );
};

export default HistoryModalAntD;
