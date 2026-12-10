import React, { Suspense, lazy, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { AuthGate } from './components/AuthGate';
import { BrandLogoLoader, GlobalSaveOverlay } from './components/GlobalSaveOverlay';
import { Layout } from './components/Layout';
import { hasPermission } from './lib/permissions';
import type { ModuleKey } from './types';

const DashboardView = lazy(() =>
  import('./modules/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const MembersView = lazy(() =>
  import('./modules/MembersView').then((m) => ({ default: m.MembersView }))
);
const ConvertsView = lazy(() =>
  import('./modules/ConvertsView').then((m) => ({ default: m.ConvertsView }))
);
const VisitorsView = lazy(() =>
  import('./modules/VisitorsView').then((m) => ({ default: m.VisitorsView }))
);
const ChildrenView = lazy(() =>
  import('./modules/ChildrenBaptismView').then((m) => ({ default: m.ChildrenView }))
);
const BaptismView = lazy(() =>
  import('./modules/ChildrenBaptismView').then((m) => ({ default: m.BaptismView }))
);
const AttendanceView = lazy(() =>
  import('./modules/AttendanceView').then((m) => ({ default: m.AttendanceView }))
);
const FinanceView = lazy(() =>
  import('./modules/FinanceView').then((m) => ({ default: m.FinanceView }))
);
const MonthlyReportView = lazy(() =>
  import('./modules/MonthlyReportView').then((m) => ({ default: m.MonthlyReportView }))
);
const TithesStatementView = lazy(() =>
  import('./modules/TithesStatementView').then((m) => ({ default: m.TithesStatementView }))
);
const SmsView = lazy(() =>
  import('./modules/SmsAssetsView').then((m) => ({ default: m.SmsView }))
);
const AssetsView = lazy(() =>
  import('./modules/SmsAssetsView').then((m) => ({ default: m.AssetsView }))
);
const UsersRolesView = lazy(() =>
  import('./modules/GovernanceView').then((m) => ({ default: m.UsersRolesView }))
);
const ReportsView = lazy(() =>
  import('./modules/GovernanceView').then((m) => ({ default: m.ReportsView }))
);
const SettingsAuditView = lazy(() =>
  import('./modules/GovernanceView').then((m) => ({ default: m.SettingsAuditView }))
);

function ModuleLoadingFallback() {
  return (
    <div className="min-h-[45vh] flex items-center justify-center">
      <div className="surface-card px-7 py-6 max-w-xs w-full">
        <BrandLogoLoader size="md" label="Opening module..." />
      </div>
    </div>
  );
}

function WorkspaceShell() {
  const { profile } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');

  const safeModule: ModuleKey = hasPermission(profile, activeModule, 'view')
    ? activeModule
    : 'dashboard';

  const handleGlobalSearch = (q: string) => {
    setGlobalSearch(q);
    if (
      q.trim().length > 0 &&
      safeModule !== 'members' &&
      hasPermission(profile, 'members', 'view')
    ) {
      setActiveModule('members');
    }
  };

  const renderModule = () => {
    switch (safeModule) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveModule} />;
      case 'members':
        return <MembersView globalSearch={globalSearch} />;
      case 'converts':
        return <ConvertsView />;
      case 'visitors':
        return <VisitorsView />;
      case 'children':
        return <ChildrenView />;
      case 'baptisms':
        return <BaptismView />;
      case 'attendance':
        return <AttendanceView />;
      case 'finance':
        return <FinanceView />;
      case 'monthly_report':
        return <MonthlyReportView />;
      case 'tithes_statement':
        return <TithesStatementView />;
      case 'sms':
        return <SmsView />;
      case 'assets':
        return <AssetsView />;
      case 'users':
        return <UsersRolesView />;
      case 'reports':
        return <ReportsView />;
      case 'settings':
        return <SettingsAuditView />;
      default:
        return <DashboardView onNavigate={setActiveModule} />;
    }
  };

  return (
    <Layout
      activeModule={safeModule}
      onSelectModule={setActiveModule}
      globalSearch={globalSearch}
      onGlobalSearch={handleGlobalSearch}
    >
      <Suspense fallback={<ModuleLoadingFallback />}>{renderModule()}</Suspense>
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AuthGate>
            <DataProvider>
              <WorkspaceShell />
            </DataProvider>
          </AuthGate>
          <GlobalSaveOverlay />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
