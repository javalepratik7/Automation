// src/App.jsx: the routes.
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout.jsx';
import { JobsPage } from './pages/JobsPage.jsx';
import { StatusPage } from './pages/StatusPage.jsx';
import { NaukriLoginPage } from './pages/NaukriLoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<JobsPage />} />
        <Route path="naukri-login" element={<NaukriLoginPage />} />
        <Route path="status" element={<StatusPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
