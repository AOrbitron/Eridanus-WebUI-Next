import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { AppLayout } from '@/components/AppLayout';
import { LoginPage } from '@/pages/LoginPage';
import { SecuritySetupPage } from '@/pages/SecuritySetupPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { MasterChatPage } from '@/pages/MasterChatPage';
import { WebQQPage } from '@/pages/WebQQPage';
import { CliWorkbenchPage } from '@/pages/CliWorkbenchPage';
import { Live2DPage } from '@/pages/Live2DPage';
import { ModelsPage } from '@/pages/ModelsPage';
import { PersonasPage } from '@/pages/PersonasPage';
import { SandboxPage } from '@/pages/SandboxPage';
import { MfacePage } from '@/pages/MfacePage';
import { FunctionsPage } from '@/pages/FunctionsPage';
import { LogsPage } from '@/pages/LogsPage';
import { DatabasesPage } from '@/pages/DatabasesPage';
import { QZonePage } from '@/pages/QZonePage';
import { SchedulesPage } from '@/pages/SchedulesPage';
import { UsersPage } from '@/pages/UsersPage';
import { ConfigCenterPage } from '@/pages/ConfigCenterPage';
import { MenuEditorPage } from '@/pages/MenuEditorPage';
import { OpsPage } from '@/pages/OpsPage';
import { AboutPage } from '@/pages/AboutPage';

const AuthGuard: React.FC<{ children: React.ReactNode; allowSecuritySetup?: boolean }> = ({
  children,
  allowSecuritySetup = false,
}) => {
  const { authenticated, authChecked, mustChangePassword, setAuth } = useAppStore();
  const navigate = useNavigate();

  useEffect(() => {
    const onUnauthorized = () => {
      setAuth(false, '', false);
      navigate('/login', { replace: true });
    };
    window.addEventListener('eridanus:unauthorized', onUnauthorized);

    if (!authChecked) {
      api
        .getProfile()
        .then((res) => {
          if (res?.account) {
            setAuth(true, res.account, Boolean(res.must_change_password));
          } else {
            setAuth(false, '', false);
            navigate('/login', { replace: true });
          }
        })
        .catch(() => {
          setAuth(false, '', false);
          navigate('/login', { replace: true });
        });
    }

    return () => window.removeEventListener('eridanus:unauthorized', onUnauthorized);
  }, [authChecked, navigate, setAuth]);

  if (!authChecked) {
    return (
      <div
        className="h-screen w-full flex items-center justify-center text-xs m-mono"
        style={{ color: 'var(--muted)' }}
      >
        正在校验会话…
      </div>
    );
  }
  if (!authenticated) return <Navigate to="/login" replace />;
  if (mustChangePassword && !allowSecuritySetup) {
    return <Navigate to="/security-setup" replace />;
  }
  if (!mustChangePassword && allowSecuritySetup) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/user/login" element={<Navigate to="/login" replace />} />
        <Route
          path="/security-setup"
          element={
            <AuthGuard allowSecuritySetup>
              <SecuritySetupPage />
            </AuthGuard>
          }
        />

        <Route
          path="/"
          element={
            <AuthGuard>
              <AppLayout />
            </AuthGuard>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="chat" element={<MasterChatPage />} />
          <Route path="webqq" element={<WebQQPage />} />
          <Route path="cli" element={<CliWorkbenchPage />} />
          <Route path="live2d" element={<Live2DPage />} />
          <Route path="live2dchat" element={<Navigate to="/live2d" replace />} />
          <Route path="models" element={<ModelsPage />} />
          <Route path="personas" element={<PersonasPage />} />
          <Route path="sandbox" element={<SandboxPage />} />
          <Route path="mface" element={<MfacePage />} />
          <Route path="functions" element={<FunctionsPage />} />
          <Route path="functionManager" element={<Navigate to="/functions" replace />} />
          <Route path="logs" element={<LogsPage />} />
          <Route path="diagnosis" element={<Navigate to="/logs" replace />} />
          <Route path="databases" element={<DatabasesPage />} />
          <Route path="qzone" element={<QZonePage />} />
          <Route path="schedules" element={<SchedulesPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="userManager" element={<Navigate to="/users" replace />} />
          <Route path="config" element={<ConfigCenterPage />} />
          <Route path="configEditor/*" element={<Navigate to="/config" replace />} />
          <Route path="menu" element={<MenuEditorPage />} />
          <Route path="menuEditor" element={<Navigate to="/menu" replace />} />
          <Route path="ops" element={<OpsPage />} />
          <Route path="tools" element={<Navigate to="/ops" replace />} />
          <Route path="about" element={<AboutPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
};
export default App;
