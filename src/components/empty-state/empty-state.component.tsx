import React from 'react';
import { clsx } from 'clsx';
import './empty-state.style.scss';

interface IProps {
  icon?: React.ReactNode;
  title: React.ReactNode;
  text?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const EmptyState: React.FC<IProps> = ({ icon, title, text, action, className, size = 'md' }) => (
  <div className={clsx('empty-state', `empty-state--${size}`, className)} role="status">
    {icon && <div className="empty-state__icon">{icon}</div>}
    <h3 className="empty-state__title">{title}</h3>
    {text && <p className="empty-state__text">{text}</p>}
    {action && <div className="empty-state__action">{action}</div>}
  </div>
);

export default EmptyState;
