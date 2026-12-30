import { useCallback, useEffect, useRef, useState } from 'react';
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
import { fetchGroupByUsername, fetchUserMemberships } from './lib/groups';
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
  const [lastGroup, setLastGroup] = useState<{ username: string; groupName: string } | null>(() => {
    try {
      const raw = window.localStorage.getItem('nior_last_group');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { username?: unknown; groupName?: unknown };
      if (typeof parsed?.username === 'string' && typeof parsed?.groupName === 'string') {
        return { username: parsed.username, groupName: parsed.groupName };
      }
    } catch {
      // Ignore storage errors
    }
    return null;
  });
  const autoOpenedRef = useRef(false);
  const membershipCheckedForRef = useRef<string | null>(null);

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
        setLastGroup((prev) => {
          if (prev?.username === username) {
            try {
              window.localStorage.removeItem('nior_last_group');
            } catch {
              // Ignore storage errors
            }
            return null;
          }
          return prev;
        });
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

  // On fresh app open at '/', open the user's group automatically if they are in one.
  // Home remains a secondary option when they explicitly tap HOME.
  useEffect(() => {
    if (autoOpenedRef.current) return;
    if (route.page !== 'home') {
      autoOpenedRef.current = true;
      return;
    }

    if (lastGroup) {
      autoOpenedRef.current = true;
      const path =
        lastGroup.username === 'nior-group' ? '/g/nior-group' : `/g/${lastGroup.username}`;
      window.history.replaceState({}, '', path);
      setRoute(parseRoute());
      if (lastGroup.username === 'nior-group') {
        loadFlagship();
      }
      return;
    }

    if (!authReady || !user) return;
    if (membershipCheckedForRef.current === user.uid) return;
    membershipCheckedForRef.current = user.uid;

    let cancelled = false;
    fetchUserMemberships(user.uid)
      .then((memberships) => {
        if (cancelled || autoOpenedRef.current) return;
        if (memberships.length > 0) {
          const first = memberships[0];
          const entry = { username: first.username, groupName: first.groupName };
          setLastGroup(entry);
          try {
            window.localStorage.setItem('nior_last_group', JSON.stringify(entry));
          } catch {
            // Ignore storage errors
          }
          autoOpenedRef.current = true;
          const path = first.username === 'nior-group' ? '/g/nior-group' : `/g/${first.username}`;
          window.history.replaceState({}, '', path);
          setRoute(parseRoute());
          if (first.username === 'nior-group') {
            loadFlagship();
          }
        } else {
          autoOpenedRef.current = true;
        }
      })
      .catch(() => {
        // Leave on Home if membership check fails
      });

    return () => {
      cancelled = true;
    };
  }, [route.page, lastGroup, authReady, user, loadFlagship]);

  const navigate = (path: string, nextOpenCreate = false) => {
    autoOpenedRef.current = true;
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

  const currentGroupName =
    route.page === 'group'
      ? groupData?.meta?.username === route.username
        ? groupData.settings.groupName
        : `@${route.username}`
      : route.page === 'flagship'
        ? flagshipData?.settings.groupName || 'NIOR GROUP'
        : null;

  useEffect(() => {
    if (!currentUsername || !currentGroupName) return;
    if (route.page === 'group' && groupData?.meta?.username !== route.username) return;
    const entry = { username: currentUsername, groupName: currentGroupName };
    setLastGroup(entry);
    try {
      window.localStorage.setItem('nior_last_group', JSON.stringify(entry));
    } catch {
      // Ignore storage errors
    }
  }, [currentUsername, currentGroupName, route, groupData]);

  const topBar = (
    <TopBar
      user={user}
      isHome={route.page === 'home'}
      currentUsername={currentUsername}
      currentGroupName={currentGroupName}
      lastGroup={lastGroup}
      onGoHome={() => navigate('/')}
      onGoGroups={() => navigate('/groups')}
      onOpenCreate={() => navigate('/groups', true)}
      onOpenGroup={(u) => navigate(u === 'nior-group' ? '/g/nior-group' : `/g/${u}`)}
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
            onGroupDeleted={() => {
              setLastGroup((prev) => {
                if (prev?.username === route.username) {
                  try {
                    window.localStorage.removeItem('nior_last_group');
                  } catch {
                    // Ignore storage errors
                  }
                  return null;
                }
                return prev;
              });
              navigate('/groups');
            }}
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
