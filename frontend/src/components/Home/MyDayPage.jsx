import { lazy, Suspense } from 'react';
import { Skeleton } from 'antd';
import { useGetSettingsQuery } from '../../api/settingsApi';
import { routeRestricted } from '../../apps/registry';
import useCan, { useRoles } from '../../utils/useCan';
import MyDay from './MyDay';
import './MyDay.styles.css';

const AdminSales = lazy(() => import('../../concepts/Home/ReportDashboard'));
const StaffSales = lazy(() => import('../../concepts/Home/NewPageWrapper'));

export default function MyDayPage() {
  const can = useCan();
  const roles = useRoles();
  const { data: settings } = useGetSettingsQuery();
  const showSales =
    settings && can('orders', 'view') && !routeRestricted(settings.data?.apps, roles, '/dashboard');
  const Sales = roles.some((role) => role === 'ADMIN' || role === 'SUPER_ADMIN')
    ? AdminSales
    : StaffSales;

  return (
    <div className="page-wrapper">
      <div className="content my-day-page">
        <MyDay />
        {showSales && (
          <Suspense fallback={<Skeleton active paragraph={{ rows: 4 }} />}>
            <Sales />
          </Suspense>
        )}
      </div>
    </div>
  );
}
