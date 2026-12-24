import RecordActions from '../../components/Common/RecordActions';
import { recordProps } from '../../components/Common/recordProps';
import './FgsRow.styles.css';
// src/components/purchase/FGSRow.jsx
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Select } from 'antd';
import { EditOutlined, DeleteOutlined } from '../Common/AppIcons.js';

import PermissionGate from '../../context/PermissionGate';

const FGSRow = ({
  fgs,
  idx,
  vendorMap,
  filters,
  handleEditFGS,
  handleDeleteFGSClick,
  handleConvertToPO,
  editingFGSStatusId,
  setEditingFGSStatusId,
  handleFGSStatusChange,
  isUpdatingFGSStatus,
  fgsStatuses,
  getFGSStatusBg,
  getFGSStatusColor,
}) => {
  const navigate = useNavigate();
  const createdByDisplay = fgs?.createdBy ? (
    fgs.createdBy.name || fgs.createdBy.email || fgs.createdBy.username || '—'
  ) : (
    <span className="fv2-fgsrow-1c4fbec42f">—</span>
  );

  const serial = (filters.page - 1) * filters.limit + idx + 1;
  const vendorName = vendorMap[fgs.vendorId] || '—';
  const status = fgs.status || 'draft';

  return (
    <tr key={fgs.id} {...recordProps(() => navigate('/fgs/' + fgs.id))}>
      <td>{serial}</td>
      <td>
        <Link to={`/fgs/${fgs.id}`}>{fgs.fgsNumber}</Link>
      </td>
      <td>
        <PermissionGate api="write" module="field_guided_sheets">
          {editingFGSStatusId === fgs.id ? (
            <Select
              className="fv2-fgsrow-9dca2aba7f"
              value={status}
              onChange={(val) => handleFGSStatusChange(fgs.id, val)}

              loading={isUpdatingFGSStatus}
              autoFocus
              size="small"
              onBlur={() => setEditingFGSStatusId(null)}
            >
              {fgsStatuses.map((s) => (
                <Select.Option key={s} value={s}>
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </Select.Option>
              ))}
            </Select>
          ) : (
            <div
              className="d-flex align-items-center gap-2 pointer"
              onClick={() => setEditingFGSStatusId(fgs.id)}
            >
              <span
                className={`priority-badge status-${status}` + ' fv2-fgsrow-695bf80881'}
                style={{
                  borderRadius: '4px',
                  backgroundColor: getFGSStatusBg(status),
                  color: getFGSStatusColor(status),
                  border: `1px solid #ef9a9a`,
                }}
              >
                {status.charAt(0).toUpperCase() + status.slice(1)}
              </span>
              <EditOutlined data-record-control className="fv2-fgsrow-3bb21dfc5b" />
            </div>
          )}
        </PermissionGate>
      </td>
      <td>{vendorName}</td>
      <td>{fgs.totalAmount ? `Rs. ${fgs.totalAmount}` : '—'}</td>
      <td>{fgs.orderDate ? new Date(fgs.orderDate).toLocaleDateString('en-IN') : '—'}</td>
      <td>
        {fgs.expectDeliveryDate
          ? new Date(fgs.expectDeliveryDate).toLocaleDateString('en-IN')
          : '—'}
      </td>
      <td>{createdByDisplay}</td>
      <td>
        <div className="d-flex gap-2">
          <PermissionGate api="edit" module="field_guided_sheets">
            <EditOutlined
              data-record-control
              className="fv2-fgsrow-cb158fae2c"
              onClick={() => handleEditFGS(fgs)}
            />
          </PermissionGate>

          <PermissionGate api="delete" module="field_guided_sheets">
            <RecordActions
              items={[
                {
                  key: 'delete',
                  danger: true,
                  label: 'Delete',
                  icon: <DeleteOutlined />,
                  onClick: () => handleDeleteFGSClick(fgs.id),
                },
                status === 'approved' && {
                  key: 'convert',
                  label: 'Convert to PO',
                  onClick: () => handleConvertToPO(fgs.id, fgs.fgsNumber),
                },
              ]}
            />
          </PermissionGate>
        </div>
      </td>
    </tr>
  );
};

export default FGSRow;
