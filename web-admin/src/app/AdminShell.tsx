import { LogOut } from 'lucide-react';
import logoMark from '../assets/logo-mark.png';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { can } from '../auth/permissions';
import { Badge, Button, useConfirm, useToast } from '../ui';
import { ModalHost } from './ModalHost';
import { adminPages } from './registry';

// Menu = registry entries the signed-in admin may open, grouped, with the account at the bottom. No
// drawer: on narrow screens the menu becomes a scrolling bar at the top.
export function AdminShell() {
  const { user, logout } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const visible = adminPages.filter(page => can(user, page.access));
  const groups = [...new Set(visible.map(page => page.group))];

  const onLogout = async () => {
    if (await confirm({ title: 'Đăng xuất?', message: 'Bạn sẽ cần đăng nhập lại để tiếp tục.', confirmLabel: 'Đăng xuất' })) {
      await logout();
      toast('Bạn đã đăng xuất.');
    }
  };

  return (
    <div className="shell">
      <aside className="shell-side">
        <div className="brand">
          <img className="brand-mark" src={logoMark} alt="" />
          <span>StudySpace</span>
        </div>
        <nav className="nav" aria-label="Menu quản trị">
          {groups.map(group => (
            <div className="nav-group" key={group}>
              <span className="nav-title">{group}</span>
              {visible
                .filter(page => page.group === group)
                .map(page => (
                  <NavLink key={page.id} to={`/${page.path}`} className="nav-link">
                    <page.icon size={18} aria-hidden />
                    {page.label}
                  </NavLink>
                ))}
            </div>
          ))}
        </nav>
        <div className="account">
          <div className="who">
            <strong>{user?.profile.displayName ?? user?.email}</strong>
            <span title={user?.email}>{user?.email}</span>
          </div>
          <Badge tone="accent">{user?.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'}</Badge>
          <Button variant="ghost" small onClick={onLogout}>
            <LogOut size={16} aria-hidden /> Đăng xuất
          </Button>
        </div>
      </aside>
      <main className="shell-main" id="main">
        <Outlet />
      </main>
      <ModalHost />
    </div>
  );
}
