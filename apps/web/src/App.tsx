import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import PageLoading from './components/PageLoading';
import RequireAuth from './components/RequireAuth';

// Route-level code splitting keeps the first screen light; the shell stays put
// while each screen's chunk loads.
const Home = lazy(() => import('./pages/Home'));
const Community = lazy(() => import('./pages/Community'));
const Directory = lazy(() => import('./pages/Directory'));
const Projects = lazy(() => import('./pages/Projects'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'));
const Events = lazy(() => import('./pages/Events'));
const Give = lazy(() => import('./pages/Give'));
const Messages = lazy(() => import('./pages/Messages'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Search = lazy(() => import('./pages/Search'));
const Admin = lazy(() => import('./pages/Admin'));
const Profile = lazy(() => import('./pages/Profile'));
const Join = lazy(() => import('./pages/Join'));
const SignIn = lazy(() => import('./pages/SignIn'));
const NotFound = lazy(() => import('./pages/NotFound'));

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div className="grid min-h-dvh place-items-center bg-jbj-ivory"><PageLoading /></div>}>
        <Routes>
          {/* Public: the invitation link and sign-in live outside the member shell. */}
          <Route path="/join" element={<Join />} />
          <Route path="/signin" element={<SignIn />} />

          {/* Everything else needs an active session. */}
          <Route element={<RequireAuth />}>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="community" element={<Community />} />
              <Route path="directory" element={<Directory />} />
              <Route path="projects" element={<Projects />} />
              <Route path="projects/:id" element={<ProjectDetail />} />
              <Route path="events" element={<Events />} />
              <Route path="messages" element={<Messages />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="search" element={<Search />} />
              <Route path="give" element={<Give />} />
              <Route path="admin" element={<Admin />} />
              <Route path="profile" element={<Profile />} />
              <Route path="calendar" element={<Navigate to="/events" replace />} />
              <Route path="zakat" element={<Navigate to="/give" replace />} />
              <Route path="sadaqah" element={<Navigate to="/give" replace />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
