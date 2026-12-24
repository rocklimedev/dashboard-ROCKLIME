import RecordActions from '../../components/Common/RecordActions';
import { recordProps } from '../../components/Common/recordProps';
import DealDocuments from './DealDocuments';
import ModalShell from '../../components/Common/ModalShell';
import './DealDetails.styles.css';
import './crm.css';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Breadcrumb,
  Button,
  Checkbox,
  DatePicker,
  Descriptions,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Skeleton,
  Space,
  Tag,
  Timeline,
  Tabs,
  Tooltip,
  Typography,
  theme,
} from 'antd';
import { toast } from 'sonner';
import {
  AppstoreOutlined,
  HistoryOutlined,
  FileTextOutlined,
  PhoneOutlined,
  WhatsAppOutlined,
  UserAddOutlined,
  FileAddOutlined,
  LinkOutlined,
  EditOutlined,
  DeleteOutlined,
  CloudSyncOutlined,
  ExclamationCircleFilled,
  CalendarOutlined,
} from '../../components/Common/AppIcons.js';
import dayjs from 'dayjs';
import {
  useAddDealNoteMutation,
  useAddDealTaskMutation,
  useBiginPushMutation,
  useDealCustomerMutation,
  useDeleteDealMutation,
  useDeleteDealTaskMutation,
  useGetCrmDealQuery,
  useGetCrmMetaQuery,
  useLinkDealDocumentMutation,
  useLinkDealQuotationMutation,
  useMoveDealMutation,
  useUpdateDealTaskMutation,
} from '../../api/crmApi';
import { useGetCustomerByIdQuery, useGetCustomersQuery } from '../../api/customerApi';
import useCan from '../../utils/useCan';
import DealFormModal from './DealFormModal';
import { ACTIVITY_LABEL, TAG_COLOR, dueText, isLate, lakh, waLink } from './crmUtils';

const { Text, Title } = Typography;
const NOTE_KINDS = [
  { value: 'note', label: 'Note' },
  { value: 'call', label: 'Call' },
  { value: 'visit', label: 'Visit' },
  { value: 'whatsapp', label: 'WhatsApp' },
];

/** Ask for the lost reason (one click on a common one). */
export function LostReasonModal({ open, onCancel, onOk, reasons = [] }) {
  const [reason, setReason] = useState('');
  return (
    <ModalShell
      open={open}
      title="Why was the deal lost?"
      okText="Mark lost"
      okButtonProps={{ danger: true, disabled: !reason.trim() }}
      onCancel={onCancel}
      onOk={() => onOk(reason.trim())}
      destroyOnHidden
      afterClose={() => setReason('')}
    >
      <Space className="fv2-dealdrawer-fff94b34e7" wrap size={6}>
        {reasons.map((r) => (
          <Tag.CheckableTag key={r} checked={reason === r} onChange={() => setReason(r)}>
            {r}
          </Tag.CheckableTag>
        ))}
      </Space>
      <Input
        placeholder="Or write the reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </ModalShell>
  );
}

export default function DealDetails() {
  const { token } = theme.useToken();
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = ['timeline', 'documents'].includes(params.get('tab'))
    ? params.get('tab')
    : 'overview';
  function changeTab(key) {
    const next = new URLSearchParams(params);
    if (key === 'overview') next.delete('tab');
    else next.set('tab', key);
    setParams(next, { preventScrollReset: true });
  }
  const can = useCan();
  const canEdit = can('crm', 'edit');
  const { currentData: data, isFetching, error } = useGetCrmDealQuery(id, { skip: !id });
  const { data: meta } = useGetCrmMetaQuery();
  const [moveDeal] = useMoveDealMutation();
  const [addNote, { isLoading: noting }] = useAddDealNoteMutation();
  const [addTask, { isLoading: tasking }] = useAddDealTaskMutation();
  const [updateTask] = useUpdateDealTaskMutation();
  const [deleteTask] = useDeleteDealTaskMutation();
  const [makeCustomer, { isLoading: makingCustomer }] = useDealCustomerMutation();
  const [linkQuotation] = useLinkDealQuotationMutation();
  const [linkDocument] = useLinkDealDocumentMutation();
  const [deleteDeal] = useDeleteDealMutation();
  const [push] = useBiginPushMutation();

  const [noteKind, setNoteKind] = useState('note');
  const [note, setNote] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState(dayjs().add(1, 'day'));
  const [lostOpen, setLostOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const deal = data?.deal;
  const canViewCustomer = can('customers', 'view');
  const { currentData: customerRecord, isFetching: loadingCustomer } = useGetCustomerByIdQuery(
    deal?.customerId,
    { skip: !deal?.customerId || !canViewCustomer },
  );
  const customer = customerRecord?.data;
  const phone = customer?.mobileNumber || deal?.phone;
  const [customerSearch, setCustomerSearch] = useState('');
  const { currentData: matchingCustomers, isFetching: searchingCustomers } = useGetCustomersQuery(
    { search: customerSearch },
    {
      skip:
        !deal ||
        Boolean(deal.customerId) ||
        !canEdit ||
        !canViewCustomer ||
        customerSearch.trim().length < 2,
    },
  );
  const stages = meta?.stages || [];
  const err = (e, fallback) => toast.error(e?.data?.message || fallback);

  const toStage = async (stage, lostReason) => {
    if (stage === 'lost' && !lostReason) return setLostOpen(true);
    try {
      await moveDeal({ id, stage, lostReason }).unwrap();
      toast.success(`Moved to ${stages.find((s) => s.id === stage)?.label}`);
    } catch (e) {
      err(e, 'Could not move the deal');
    }
  };

  const saveNote = async () => {
    if (!note.trim()) return;
    try {
      await addNote({ id, text: note, kind: noteKind }).unwrap();
      setNote('');
    } catch (e) {
      err(e, 'Could not save');
    }
  };
  const saveTask = async (title = taskTitle, due = taskDue) => {
    if (!title.trim()) return toast.info('Write the follow-up first');
    try {
      await addTask({ id, title, dueDate: due ? due.format('YYYY-MM-DD') : null }).unwrap();
      setTaskTitle('');
    } catch (e) {
      err(e, 'Could not add the follow-up');
    }
  };

  const ensureCustomer = async () => {
    const r = await makeCustomer({ id }).unwrap();
    if (r.created) toast.success('Customer created');
    return r.customerId;
  };
  const startQuotation = async () => {
    try {
      const customerId = await ensureCustomer();
      navigate(`/cart/quotation?customer=${customerId}&deal=${id}`);
    } catch (e) {
      err(e, 'Could not make the customer');
    }
  };

  const menu = {
    items: [
      { key: 'push', icon: <CloudSyncOutlined />, label: 'Send to Bigin now' },
      can('crm', 'delete') && { type: 'divider' },
      can('crm', 'delete') && {
        key: 'delete',
        icon: <DeleteOutlined />,
        label: 'Delete deal',
        danger: true,
      },
    ],
    onClick: ({ key }) => {
      if (key === 'push')
        push(id)
          .unwrap()
          .then((r) => toast.success(r?.skipped ? 'Bigin is not connected' : 'Sent to Bigin'))
          .catch((e) => err(e, 'Bigin refused the deal'));
      if (key === 'delete')
        Modal.confirm({
          title: 'Delete this deal?',
          content: deal?.biginId
            ? 'It is deleted in Zoho Bigin too.'
            : 'Its notes and follow-ups are deleted too.',
          okText: 'Delete',
          okButtonProps: { danger: true },
          onOk: async () => {
            await deleteDeal(id).unwrap();
            toast.success('Deal deleted');
            navigate('/crm', { replace: true });
          },
        });
    },
  };

  const openTasks = (data?.tasks || []).filter((t) => !t.done);
  const doneTasks = (data?.tasks || []).filter((t) => t.done);
  const stageIdx = stages.findIndex((s) => s.id === deal?.stage);

  return (
    <div className="page-wrapper crm-page">
      <div
        className="content deal-details"
        style={{
          '--deal-bg': token.colorBgContainer,
          '--deal-line': token.colorBorderSecondary,
          '--deal-text': token.colorText,
          '--deal-muted': token.colorTextSecondary,
          '--deal-soft': token.colorFillQuaternary,
          '--deal-accent': token.colorPrimary,
          '--deal-radius': token.borderRadiusLG + 'px',
        }}
      >
        <Breadcrumb
          items={[
            { title: <Link to="/crm">Deals</Link> },
            { title: deal?.title || 'Deal details' },
          ]}
        />
        {!deal && error ? (
          <Alert type="error" showIcon message={error.data?.message || 'Could not load the deal'} />
        ) : !deal ? (
          <Skeleton active paragraph={{ rows: 10 }} />
        ) : (
          <>
            <div className="deal-details__header">
              <div className="fv2-dealdrawer-8dc350e844">
                <Title
                  className="fv2-dealdrawer-77afeae61c"
                  level={2}
                  ellipsis={{ tooltip: deal.title }}
                >
                  {deal.title}
                </Title>
                <Space className="fv2-dealdrawer-81c0bcec28" size={6} wrap>
                  {deal.tag && <Tag color={TAG_COLOR[deal.tag]}>{deal.tag}</Tag>}
                  {deal.source && <Tag>{deal.source}</Tag>}
                  {deal.customerType && <Tag>{deal.customerType}</Tag>}
                  <BiginBadge deal={deal} />
                </Space>
              </div>
              <div className="deal-actions">
                <div className="deal-value">
                  <span>Deal value</span>
                  <Text className="fv2-dealdrawer-92af5aba04" strong>
                    {deal.amount ? lakh(deal.amount) : 'No value yet'}
                  </Text>
                </div>
                {canEdit && (
                  <Button icon={<EditOutlined />} onClick={() => setEditOpen(true)}>
                    Edit deal
                  </Button>
                )}
                {canEdit && can('quotations', 'write') && (
                  <Button type="primary" icon={<FileAddOutlined />} onClick={startQuotation}>
                    New quotation
                  </Button>
                )}

                <RecordActions {...menu} label="Deal actions" size="middle" />
              </div>
            </div>

            <section className="crm-section" aria-labelledby="deal-stages">
              <div className="deal-details__section-header">
                <h3 id="deal-stages" className="crm-section__title">
                  Pipeline <Tag>{stages[stageIdx]?.label || deal.stage}</Tag>
                </h3>
                <Space className="fv2-dealdrawer-4f17684b92" size={6} wrap>
                  {deal.stage === 'lost' ? (
                    <Tag color="red">Lost · {deal.lostReason}</Tag>
                  ) : deal.stage === 'nurture' ? (
                    <Tag>Nurture later</Tag>
                  ) : null}
                  <Button
                    size="small"
                    disabled={!canEdit || deal.stage === 'nurture'}
                    onClick={() => toStage('nurture')}
                  >
                    Nurture later
                  </Button>
                  <Button
                    size="small"
                    danger
                    disabled={!canEdit || deal.stage === 'lost'}
                    onClick={() => toStage('lost')}
                  >
                    Mark lost
                  </Button>
                  <Text className="fv2-dealdrawer-36c67568f6" type="secondary">
                    {deal.daysInStage ?? 0} {deal.daysInStage === 1 ? 'day' : 'days'} in stage
                  </Text>
                </Space>
              </div>
              <div className="crm-steps">
                {stages
                  .filter((s) => !s.closed)
                  .map((s, i) => (
                    <button
                      key={s.id}
                      aria-current={s.id === deal.stage ? 'step' : undefined}
                      className={`crm-step ${s.id === deal.stage ? 'is-current' : ''} ${i < stageIdx && !['nurture', 'lost'].includes(deal.stage) ? 'is-done' : ''}`}
                      style={{ '--c': s.color }}
                      disabled={!canEdit}
                      onClick={() => toStage(s.id)}
                      title={s.label}
                    >
                      <span aria-hidden="true">
                        {i < stageIdx && !['nurture', 'lost'].includes(deal.stage) ? '✓' : i + 1}
                      </span>
                      {s.label}
                    </button>
                  ))}
              </div>
            </section>
            <Tabs
              className="deal-tabs"
              activeKey={tab}
              onChange={changeTab}
              items={[
                {
                  key: 'overview',
                  label: 'Overview',
                  icon: <AppstoreOutlined />,
                  children: (
                    <div className="deal-columns">
                      <div className="deal-stack">
                        {deal.description && (
                          <section className="crm-section">
                            <h3 className="crm-section__title">Requirements</h3>
                            <div className="crm-req">{deal.description}</div>
                          </section>
                        )}

                        {/* follow-ups */}
                        <div className="crm-section">
                          <div className="crm-section__title">
                            <CalendarOutlined /> Follow-ups{' '}
                            {openTasks.length ? <Tag>{openTasks.length}</Tag> : null}
                          </div>
                          {canEdit && (
                            <Space.Compact className="fv2-dealdrawer-eadcb28e4b">
                              <Input
                                aria-label="Follow-up task"
                                placeholder="Add a follow-up…"
                                value={taskTitle}
                                onChange={(e) => setTaskTitle(e.target.value)}
                                onPressEnter={() => saveTask()}
                              />
                              <DatePicker
                                className="fv2-dealdrawer-79e8313501"
                                value={taskDue}
                                onChange={setTaskDue}
                                format="D MMM"

                                allowClear={false}
                              />
                              <Button type="primary" loading={tasking} onClick={() => saveTask()}>
                                Add
                              </Button>
                            </Space.Compact>
                          )}
                          {canEdit && (
                            <Space className="fv2-dealdrawer-eea539ec6c" size={4} wrap>
                              {[
                                ['Call tomorrow', 1],
                                ['Send catalogue today', 0],
                                ['Showroom visit in 3 days', 3],
                                ['Follow up next week', 7],
                              ].map(([t, d]) => (
                                <Tag.CheckableTag
                                  key={t}
                                  checked={false}
                                  onChange={() =>
                                    saveTask(
                                      t.replace(/ (tomorrow|today|in 3 days|next week)$/, ''),
                                      dayjs().add(d, 'day'),
                                    )
                                  }
                                >
                                  + {t}
                                </Tag.CheckableTag>
                              ))}
                            </Space>
                          )}
                          {openTasks.map((t) => (
                            <div key={t.id} className="crm-task">
                              <Checkbox
                                checked={false}
                                disabled={!canEdit}
                                onChange={() =>
                                  updateTask({ taskId: t.id, done: true })
                                    .unwrap()
                                    .catch((e) => err(e, 'Could not update'))
                                }
                              >
                                {t.title}
                              </Checkbox>
                              <Space size={4}>
                                {t.dueDate && (
                                  <Tag
                                    color={
                                      isLate(t.dueDate)
                                        ? 'red'
                                        : dueText(t.dueDate) === 'today'
                                          ? 'orange'
                                          : 'default'
                                    }
                                  >
                                    {dueText(t.dueDate)}
                                  </Tag>
                                )}
                                {canEdit && (
                                  <Popconfirm
                                    title="Delete this follow-up?"
                                    onConfirm={() => deleteTask(t.id)}
                                  >
                                    <Button size="small" type="text" icon={<DeleteOutlined />} />
                                  </Popconfirm>
                                )}
                              </Space>
                            </div>
                          ))}
                          {!openTasks.length && (
                            <Text type="secondary">
                              Nothing planned. Add the next step so the deal does not go cold.
                            </Text>
                          )}
                          {doneTasks.length > 0 && (
                            <Text className="fv2-dealdrawer-2619739552" type="secondary">
                              {doneTasks.length} done
                            </Text>
                          )}
                        </div>
                      </div>
                      <aside className="deal-stack">
                        <section
                          className="crm-section"
                          aria-labelledby="deal-customer"
                          {...recordProps(
                            deal.customerId && canViewCustomer
                              ? () => navigate('/customer/' + deal.customerId)
                              : null,
                          )}
                        >
                          <div className="deal-details__section-header">
                            <h3 id="deal-customer" className="crm-section__title">
                              Customer
                            </h3>
                            <Space size={6} wrap>
                              {phone && (
                                <Button
                                  icon={<PhoneOutlined />}
                                  href={`tel:${phone}`}
                                  aria-label="Call customer"
                                />
                              )}
                              {phone && (
                                <Button
                                  className="fv2-dealdrawer-f95bb9174a"
                                  icon={<WhatsAppOutlined />}
                                  href={waLink(
                                    phone,
                                    `Namaste ${customer?.name || deal.contactName || ''}, `,
                                  )}
                                  aria-label="Message customer on WhatsApp"
                                  target="_blank"
                                  rel="noreferrer"
                                />
                              )}
                            </Space>
                          </div>
                          {loadingCustomer ? (
                            <Skeleton active paragraph={{ rows: 2 }} />
                          ) : (
                            <Descriptions
                              size="small"
                              column={1}
                              colon={false}
                              items={[
                                ['Name', customer?.name || deal.customerName || deal.contactName],
                                ['Company', customer?.companyName || deal.company],
                                ['Phone', phone],
                                ['Email', customer?.email || deal.email],
                                ['City', deal.city],
                                ['Customer type', customer?.customerType || deal.customerType],
                                ['GST number', customer?.gstNumber],
                                ['Deal owner', deal.ownerName],
                              ]
                                .filter(([, value]) => value)
                                .map(([label, value]) => ({ key: label, label, children: value }))}
                            />
                          )}
                          <div className="crm-links">
                            {!deal.customerId && (
                              <Button
                                icon={<UserAddOutlined />}
                                loading={makingCustomer}
                                disabled={!canEdit}
                                onClick={() =>
                                  ensureCustomer().catch((e) =>
                                    err(e, 'Could not make the customer'),
                                  )
                                }
                              >
                                Make customer
                              </Button>
                            )}
                            {!deal.customerId && canEdit && can('customers', 'view') && (
                              <Select
                                className="fv2-dealdrawer-f1d706d9b8"
                                aria-label="Link existing customer"
                                placeholder="Link existing customer"
                                showSearch
                                filterOption={false}
                                onSearch={setCustomerSearch}
                                loading={searchingCustomers || makingCustomer}
                                notFoundContent="Search by customer name or phone"
                                options={(matchingCustomers?.data || []).map((customer) => ({
                                  value: customer.customerId,
                                  label: [customer.name, customer.mobileNumber]
                                    .filter(Boolean)
                                    .join(' · '),
                                }))}
                                onChange={(customerId) =>
                                  makeCustomer({ id, customerId })
                                    .unwrap()
                                    .then(() => toast.success('Customer linked'))
                                    .catch((e) => err(e, 'Could not link the customer'))
                                }
                              />
                            )}
                          </div>
                        </section>

                        {data.otherDeals?.length > 0 && (
                          <div className="crm-section">
                            <div className="crm-section__title">Other deals for this customer</div>
                            {data.otherDeals.map((d) => (
                              <div
                                key={d.id}
                                className="crm-task"
                                {...recordProps(() =>
                                  navigate('/crm/deals/' + encodeURIComponent(d.id)),
                                )}
                              >
                                <Link to={`/crm/deals/${encodeURIComponent(d.id)}`}>{d.title}</Link>
                                <Space size={4}>
                                  <Tag>
                                    {stages.find((s) => s.id === d.stage)?.short || d.stage}
                                  </Tag>
                                  <Text>{lakh(d.amount)}</Text>
                                </Space>
                              </div>
                            ))}
                          </div>
                        )}
                      </aside>
                    </div>
                  ),
                },
                {
                  key: 'timeline',
                  label: 'Timeline',
                  icon: <HistoryOutlined />,
                  children: (
                    <div className="crm-section">
                      <div className="crm-section__title">Activity timeline</div>
                      {canEdit && (
                        <>
                          <Segmented
                            className="fv2-dealdrawer-6340fe60e7"
                            options={NOTE_KINDS}
                            value={noteKind}
                            onChange={setNoteKind}
                          />
                          <Input.TextArea
                            autoSize={{ minRows: 2, maxRows: 6 }}
                            placeholder={
                              noteKind === 'call'
                                ? 'What did they say on the call?'
                                : noteKind === 'visit'
                                  ? 'What did they like at the visit?'
                                  : 'Write a note'
                            }
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            onPressEnter={(e) => {
                              if (e.ctrlKey || e.metaKey) saveNote();
                            }}
                          />
                          <div className="fv2-dealdrawer-c9333c3c8f">
                            <Button
                              type="primary"
                              loading={noting}
                              disabled={!note.trim()}
                              onClick={saveNote}
                            >
                              Save{' '}
                              {NOTE_KINDS.find((k) => k.value === noteKind)?.label.toLowerCase()}
                            </Button>
                          </div>
                        </>
                      )}
                      {data.activity?.length ? (
                        <Timeline
                          items={data.activity.map((a) => ({
                            color:
                              a.kind === 'stage'
                                ? 'blue'
                                : a.kind === 'bigin'
                                  ? 'purple'
                                  : ['call', 'visit', 'whatsapp'].includes(a.kind)
                                    ? 'green'
                                    : 'gray',
                            children: (
                              <div className="crm-act">
                                <div className="crm-act__meta">
                                  <Tag bordered={false}>{ACTIVITY_LABEL[a.kind] || a.kind}</Tag>
                                  {a.userName || (a.kind === 'bigin' ? 'Zoho Bigin' : 'ERP')} ·{' '}
                                  {dayjs(a.createdAt).format('D MMM, h:mm a')}
                                </div>
                                <div className="crm-act__text">{a.text}</div>
                              </div>
                            ),
                          }))}
                        />
                      ) : (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No activity yet" />
                      )}
                    </div>
                  ),
                },
                {
                  key: 'documents',
                  label: 'Documents',
                  icon: <FileTextOutlined />,
                  children: (
                    <DealDocuments key={id} id={id} documents={data.documents} canEdit={canEdit}>
                      <div className="crm-links">
                        {canEdit &&
                          data.quotations?.some(
                            (qt) =>
                              !data.documents?.quotations.some((doc) => doc.id === qt.quotationId),
                          ) && (
                            <Select
                              className="fv2-dealdrawer-f1d706d9b8"
                              size="middle"
                              placeholder={
                                <span>
                                  <LinkOutlined /> Link a quotation
                                </span>
                              }

                              options={data.quotations
                                .filter(
                                  (qt) =>
                                    !data.documents?.quotations.some(
                                      (doc) => doc.id === qt.quotationId,
                                    ),
                                )
                                .map((qt) => ({
                                  value: qt.quotationId,
                                  label: `${qt.ref || qt.title} · ${lakh(qt.finalAmount)} · ${qt.status}`,
                                }))}
                              onChange={(quotationId) =>
                                linkQuotation({ id, quotationId })
                                  .unwrap()
                                  .then(() => toast.success('Quotation linked'))
                                  .catch((e) => err(e, 'Could not link'))
                              }
                            />
                          )}
                        {canEdit &&
                          data.orders?.some(
                            (order) => !data.documents?.orders.some((doc) => doc.id === order.id),
                          ) && (
                            <Select
                              className="fv2-dealdrawer-f1d706d9b8"
                              aria-label="Link an order"
                              placeholder="Link an order"
                              options={data.orders
                                .filter(
                                  (order) =>
                                    !data.documents?.orders.some((doc) => doc.id === order.id),
                                )
                                .map((order) => ({
                                  value: order.id,
                                  label: `Order ${order.orderNo}`,
                                }))}
                              onChange={(documentId) =>
                                linkDocument({ id, type: 'order', documentId })
                                  .unwrap()
                                  .then(() => toast.success('Order linked'))
                                  .catch((e) => err(e, 'Could not link the order'))
                              }
                            />
                          )}
                      </div>
                    </DealDocuments>
                  ),
                },
              ]}
            />
            {isFetching && (
              <Text className="fv2-dealdrawer-36c67568f6" type="secondary">
                Updating…
              </Text>
            )}
          </>
        )}
        <LostReasonModal
          open={lostOpen}
          reasons={meta?.lostReasons}
          onCancel={() => setLostOpen(false)}
          onOk={(r) => {
            setLostOpen(false);
            toStage('lost', r);
          }}
        />
        <DealFormModal open={editOpen} deal={deal} onClose={() => setEditOpen(false)} />
      </div>
    </div>
  );
}

export function BiginBadge({ deal, compact = false }) {
  if (deal.biginError)
    return (
      <Tooltip title={`Bigin: ${deal.biginError}`}>
        <Tag color="warning" icon={<ExclamationCircleFilled />}>
          {compact ? '' : 'Bigin error'}
        </Tag>
      </Tooltip>
    );
  if (deal.biginId)
    return (
      <Tooltip
        title={`In Zoho Bigin${deal.biginSyncedAt ? ` · synced ${dayjs(deal.biginSyncedAt).format('D MMM, h:mm a')}` : ''}`}
      >
        <Tag color="purple" icon={<CloudSyncOutlined />}>
          {compact ? '' : 'Bigin'}
        </Tag>
      </Tooltip>
    );
  return null;
}
