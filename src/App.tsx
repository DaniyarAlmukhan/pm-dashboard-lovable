import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import PmOverviewPage from 'pages/pm/pm-overview.page';

const App: React.FC = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Navigate to="/app/pm" replace />} />
      <Route path="/app/pm" element={<PmOverviewPage />} />
    </Routes>
  </BrowserRouter>
);

export default App;
