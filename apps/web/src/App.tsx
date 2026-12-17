import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import RequireAuth from './components/RequireAuth';
import Admin from './pages/Admin';
import Community from './pages/Community';
import Directory from './pages/Directory';
import Events from './pages/Events';
import Give from './pages/Give';
import Home from './pages/Home';
import Join from './pages/Join';
import Messages from './pages/Messages';
import NotFound from './pages/NotFound';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import ProjectDetail from './pages/ProjectDetail';
import Projects from './pages/Projects';
import SignIn from './pages/SignIn';

export default function App() {
  return (
    <BrowserRouter>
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
    </BrowserRouter>
  );
}
