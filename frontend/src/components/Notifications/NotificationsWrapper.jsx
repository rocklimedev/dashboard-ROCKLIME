import './NotificationsWrapper.styles.css';
import { Button, Dropdown, Empty, Spin, Tag } from 'antd';

import React, { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'sonner';
import { io } from 'socket.io-client';
import { parseISO, differenceInSeconds } from 'date-fns';
import { API_URL } from '../../store/config';
import {
  useGetNotificationsQuery,
  useMarkNotificationAsReadMutation,
  useClearAllNotificationsMutation,
  useDeleteNotificationMutation,
} from '../../api/notificationApi';

// Import the extracted component
import NotificationItem from './NotificationItem'; // adjust path if needed

const NotificationsOverlay = ({ isOpen, onOpenChange, children }) => {
  const { auth } = useAuth();
  const userId = auth?.user?.userId;

  const {
    data: notifications = [],
    refetch,
    isLoading,
    isError,
  } = useGetNotificationsQuery(undefined, {
    skip: !userId,
  });

  const [markNotificationAsRead] = useMarkNotificationAsReadMutation();
  const [clearAllNotifications, { isLoading: isClearing }] = useClearAllNotificationsMutation();
  const [deleteNotification] = useDeleteNotificationMutation();

  // Socket.io real-time updates
  useEffect(() => {
    if (!userId || !isOpen) return;

    const socket = io(API_URL, { transports: ['websocket'] });
    socket.on('connect', () => socket.emit('join', userId));
    socket.on('newNotification', refetch);
    socket.on('notificationsCleared', refetch);
    socket.on('notificationDeleted', refetch);
    socket.on('notificationsDeleted', refetch);

    return () => socket.disconnect();
  }, [userId, isOpen, refetch]);

  // Auto-mark notifications older than 1 hour as read
  useEffect(() => {
    if (!notifications.length) return;

    const interval = setInterval(() => {
      const now = new Date();
      notifications.forEach((n) => {
        if (!n.read && differenceInSeconds(now, parseISO(n.createdAt)) >= 3600) {
          markNotificationAsRead(n._id);
        }
      });
    }, 60_000); // check every minute

    return () => clearInterval(interval);
  }, [notifications, markNotificationAsRead]);

  const handleMarkRead = async (id) => {
    try {
      await markNotificationAsRead(id).unwrap();
    } catch {
      toast.error('Failed to mark as read');
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteNotification(id).unwrap();
      toast.success('Deleted');
    } catch {
      toast.error('Failed to delete');
    }
  };

  const handleClearAll = async () => {
    try {
      await clearAllNotifications().unwrap();
      toast.success('All cleared');
    } catch {
      toast.error('Failed to clear');
    }
  };

  const handleNotificationClick = (notification) => {
    let url = '/'; // fallback

    if (notification.type === 'like' || notification.type === 'comment') {
      url = `/post/${notification.postId || ''}`;
    } else if (notification.type === 'follow' || notification.type === 'mention') {
      url = `/u/${notification.userId?._id}`;
    } else if (notification.url) {
      url = notification.url;
    }

    window.location.href = url;

    if (!notification.read) {
      handleMarkRead(notification._id);
    }
    onOpenChange(false);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const panel = (
    <section aria-label="Notifications" className="ant-dropdown-menu notifications-panel">
      <div className="notifications-heading">
        <strong>Notifications</strong>
        {unreadCount > 0 && <Tag color="blue">{unreadCount} unread</Tag>}
        {notifications.length > 0 && (
          <Button type="text" danger size="small" loading={isClearing} onClick={handleClearAll}>
            Clear all
          </Button>
        )}
      </div>
      <div className="notifications-list">
        {!userId ? (
          <Empty description="Please log in to see notifications" />
        ) : isLoading ? (
          <div className="text-center py-5">
            <Spin />
          </div>
        ) : isError ? (
          <Empty description="Could not load notifications">
            <Button onClick={() => refetch()}>Retry</Button>
          </Empty>
        ) : notifications.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No notifications yet" />
        ) : (
          notifications.map((n) => {
            const ageSec = differenceInSeconds(new Date(), parseISO(n.createdAt));
            const canMarkManually = ageSec < 3600 && !n.read;

            return (
              <NotificationItem
                key={n._id}
                notification={n}
                onMarkRead={handleMarkRead}
                onDelete={handleDelete}
                canMarkManually={canMarkManually}
                onClickNotification={handleNotificationClick}
              />
            );
          })
        )}
      </div>
    </section>
  );

  return (
    <Dropdown
      open={isOpen}
      onOpenChange={onOpenChange}
      dropdownRender={() => panel}
      trigger={['click']}
      placement="bottomRight"
    >
      {children}
    </Dropdown>
  );
};

export default NotificationsOverlay;
