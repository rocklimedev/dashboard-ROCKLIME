import Loader from '../Common/Loader';
import React from 'react';
import { Table, Alert, Badge, Typography } from 'antd';

const { Title } = Typography;

const DataTable = ({ title, columns, dataSource, isLoading, error, rowKey }) => {
  return (
    <div>
      <Title level={4}>{title}</Title>
      {isLoading ? (
        <Loader />
      ) : error ? (
        <Alert
          message={`Error loading ${title.toLowerCase()}`}
          description={error.message}
          type="error"
        />
      ) : (
        <Table
          scroll={{ x: 'max-content' }}
          columns={columns}
          dataSource={dataSource || []}
          rowKey={rowKey}
          pagination={{ pageSize: 5 }}
          className="erp-list-table profile-table"
        />
      )}
    </div>
  );
};

export default DataTable;
