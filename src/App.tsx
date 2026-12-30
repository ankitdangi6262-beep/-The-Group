import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AdminView } from './components/AdminView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GroupsHub } from './components/GroupsHub';
import { HomePage } from './components/HomePage';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PublicView } from './components/PublicView';
import { TopBar } from './components/TopBar';
import { loadLocalBackupCache, saveLocalBackupCache } from './lib/backups';
import { auth, fetchGroupData, testConnection } from './lib/firebase';
import { fetchGroupByUsername } from './lib/groups';
import { ADMIN_EMAIL, type GroupData } from './types';

type Route =
  | { page: 'home' }
  | { page: 'flagship'; admin: false }
  | { page: 'flagship'; admin: true }
  | { page: 'groups' }
  | { page: 'group'; username: string; admin: boolean; inviteCode: string | null };

function parseRoute(): Route {
  const params = new URLSearchParams(window.location.search);
  const inviteCode = params.get('invite') || params.get('join');
  const rawPath = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash.replace(/^#/, '').replace(/\/+$/, '');
  const target = rawPath || (hash.startsWith('/') ? hash : hash ? `/${hash}` : '/');

  if (target === '/admin') {
    return { page: 'flagship', admin: true };
  }
  if (target === '/groups' || target === '/create') {
    return { page: 'groups' };
  }
  if (target === '/nior-group') {
    return { page: 'flagship', admin: false };
  }

  const groupAdminMatch = target.match(/^\/(?:g|@)\/([a-zA-Z0-9_-]+)\/admin$/);
  if (groupAdminMatch) {
    const slug = groupAdminMatch[1].toLowerCase();
    if (slug === 'nior-group') {
      return { page: 'flagship', admin: true };
    }
    return { page: 'group', username: slug, admin: true, inviteCode };
  }

  const groupMatch = target.match(/^\/(?:g|@)\/([a-zA-Z0-9_-]+)$/);
  if (groupMatch) {
    const slug = groupMatch[1].toLowerCase();
    if (slug === 'nior-group') {
      return { page: 'flagship', admin: false };
    }
    return { page: 'group', username: slug, admin: false, inviteCode };
  }

  const atMatch = target.match(/^\/@([a-zA-Z0-9_-]+)(\/admin)?$/);
  if (atMatch) {
    const slug = atMatch[1].toLowerCase();
    if (slug === 'nior-group') {
      return { page: 'flagship', admin: Boolean(atMatch[2]) };
    }
    return { page: 'group', username: slug, admin: Boolean(atMatch[2]), inviteCode };
  }

  return { page: 'home' };
}

function NiorApp() {
  const [route, setRoute] = useState<Route>(parseRoute);
  const [openCreateFlag, setOpenCreateFlag] = useState<boolean>(
    () => window.location.pathname === '/create'
  );
  const [flagshipData, setFlagshipData] = useState<GroupData | null>(null);
  const [groupData, setGroupData] = useState<GroupData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);

  const loadFlagship = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchGroupData();
      setFlagshipData(result);
      saveLocalBackupCache(null, result);
    } catch (err) {
      const cached = loadLocalBackupCache(null);
      if (cached) {
        setFlagshipData(cached.data);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load NIOR Group.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSpecificGroup = useCallback(async (username: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchGroupByUsername(username);
      if (!result) {
        setGroupData(null);
        setError(`No group found for @${username}.`);
      } else {
        setGroupData(result);
        saveLocalBackupCache(username, result);
      }
    } catch (err) {
      const cached = loadLocalBackupCache(username);
      if (cached) {
        setGroupData(cached.data);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load group.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    testConnection();
    loadFlagship();
  }, [loadFlagship]);

  useEffect(() => {
    if (route.page === 'group') {
      loadSpecificGroup(route.username);
    }
  }, [route, loadSpecificGroup]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  const navigate = (path: string, nextOpenCreate = false) => {
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
    }
    setOpenCreateFlag(nextOpenCreate);
    const nextRoute = parseRoute();
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (nextRoute.page === 'flagship') {
      loadFlagship();
    }
  };

  const isSuperAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const flagshipFilled = flagshipData?.posts.filter((p) => Boolean(p.personName)).length ?? 0;
  const flagshipTotal = flagshipData?.posts.length ?? 0;

  const currentUsername =
    route.page === 'group'
      ? route.username
      : route.page === 'flagship'
        ? 'nior-group'
        : null;

  const topBar = (
    <TopBar
      user={user}
      currentUsername={currentUsername}
      onGoHome={() => navigate('/')}
      onGoGroups={() => navigate('/groups')}
      onOpenCreate={() => navigate('/groups', true)}
    />
  );

  if (route.page === 'home') {
    return (
      <>
        {topBar}
        <HomePage
          user={user}
          flagshipName={flagshipData?.settings.groupName || 'NIOR GROUP'}
          flagshipFilled={flagshipFilled}
          flagshipTotal={flagshipTotal}
          onCreateGroup={() => navigate('/groups', true)}
          onExploreGroups={() => navigate('/groups')}
          onOpenFlagship={() => navigate('/g/nior-group')}
          onOpenGroup={(u) => navigate(`/g/${u}`)}
          onOpenGroupAdmin={(u) => navigate(`/g/${u}/admin`)}
        />
      </>
    );
  }

  if (route.page === 'groups') {
    return (
      <>
        {topBar}
        <GroupsHub
          user={user}
          flagshipName={flagshipData?.settings.groupName || 'NIOR GROUP'}
          flagshipFilled={flagshipFilled}
          flagshipTotal={flagshipTotal}
          initialOpenCreate={openCreateFlag}
          onConsumeOpenCreate={() => setOpenCreateFlag(false)}
          onOpenFlagship={() => navigate('/g/nior-group')}
          onOpenGroup={(u) => navigate(`/g/${u}`)}
          onOpenGroupAdmin={(u) => navigate(`/g/${u}/admin`)}
        />
      </>
    );
  }

  if (route.page === 'group') {
    const isGroupOwner = Boolean(
      user &&
        user.emailVerified &&
        (isSuperAdmin || (groupData?.meta && groupData.meta.ownerId === user.uid))
    );

    if (route.admin) {
      return (
        <>
          {topBar}
          <AdminView
            data={groupData}
            user={user}
            authReady={authReady}
            groupUsername={route.username}
            onRefresh={() => loadSpecificGroup(route.username)}
            onBackToSite={() => navigate(`/g/${route.username}`)}
            onGroupDeleted={() => navigate('/groups')}
          />
        </>
      );
    }

    return (
      <>
        {topBar}
        <PublicView
          data={groupData}
          loading={loading}
          error={error}
          user={user}
          inviteCodeParam={route.inviteCode}
          onRetry={() => loadSpecificGroup(route.username)}
          onOpenAdmin={() => navigate(`/g/${route.username}/admin`)}
          onOpenGroups={() => navigate('/groups')}
          isOwner={isGroupOwner}
        />
      </>
    );
  }

  // Flagship NIOR Group (/g/nior-group and /admin)
  if (route.admin) {
    return (
      <>
        {topBar}
        <AdminView
          data={flagshipData}
          user={user}
          authReady={authReady}
          groupUsername={null}
          onRefresh={loadFlagship}
          onBackToSite={() => navigate('/g/nior-group')}
          onGroupDeleted={() => navigate('/groups')}
        />
      </>
    );
  }

  return (
    <>
      {topBar}
      <PublicView
        data={flagshipData}
        loading={loading}
        error={error}
        user={user}
        inviteCodeParam={null}
        onRetry={loadFlagship}
        onOpenAdmin={() => navigate('/admin')}
        onOpenGroups={() => navigate('/groups')}
        isOwner={isSuperAdmin}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NiorApp />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
