// src/App.jsx
import { useEffect } from 'react';
import { Routes, Route, Navigate, useMatch } from 'react-router-dom';
import Login from './pages/Login';
import Startseite from './pages/Startseite';
import Forbidden from './pages/Forbidden';
import SupervisorPanel from './pages/SupervisorPanel';
import AdminPanel from './pages/AdminPanel';
import Reklamationen from './pages/Reklamationen';
import Budget from './pages/Budget';
import Bestellungen from './pages/Bestellungen';
import Cashflow from './pages/Cashflow';
import Controlling from './pages/Controlling';
import Tageskassenabrechnung from './pages/Tageskassenabrechnung';
import Tasks from './pages/Tasks';
import ProtectedRoute from './components/ProtectedRoute';
import PrivateRoute from './lib/PrivateRoute';
import { PUSH_TASKS_PAUSED } from './lib/pushTaskUi.mjs';

function App() {
  const start = useMatch('/start');
  const cashRegister = useMatch('/tageskassenabrechnung');
  const fullscreenAvailable = Boolean(start || cashRegister);

  useEffect(() => {
    // Beim Modulwechsel oder bei der Abmeldung bleibt kein App-Vollbild aktiv.
    const exitAppFullscreen = () => {
      if (document.fullscreenElement === document.documentElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };

    if (fullscreenAvailable) return exitAppFullscreen;

    document.addEventListener('fullscreenchange', exitAppFullscreen);
    exitAppFullscreen();
    return () => document.removeEventListener('fullscreenchange', exitAppFullscreen);
  }, [fullscreenAvailable]);

  return (
    <Routes>
      {/* Öffentliche Login-Seite */}
      <Route path="/" element={<Login />} />

      {/* Geschützte Startseite für alle eingeloggten User */}
      <Route
        path="/start"
        element={
          <ProtectedRoute>
            <Startseite />
          </ProtectedRoute>
        }
      />

      {/* Tageskassenabrechnung */}
      <Route
        path="/tageskassenabrechnung"
        element={
          <ProtectedRoute>
            <Tageskassenabrechnung />
          </ProtectedRoute>
        }
      />

      {/* Tasks (Detailseite) */}
      <Route
        path="/tasks"
        element={
          PUSH_TASKS_PAUSED ? <Navigate to="/start" replace /> : <ProtectedRoute><PrivateRoute roles={['Supervisor', 'Admin']}>
            <Tasks />
          </PrivateRoute></ProtectedRoute>
        }
      />

      {/* Reklamationen */}
      <Route
        path="/reklamationen"
        element={
          <ProtectedRoute>
            <Reklamationen />
          </ProtectedRoute>
        }
      />

      {/* Budgetliste (MS3) */}
      <Route
        path="/budgetliste"
        element={
          <ProtectedRoute>
            <Budget />
          </ProtectedRoute>
        }
      />

      {/* Bestellungen */}
      <Route
        path="/bestellungen"
        element={
          <ProtectedRoute>
            <Bestellungen />
          </ProtectedRoute>
        }
      />

      {/* Cashflow */}
      <Route
       path="/cashflow"
       element={
        <ProtectedRoute>
        <Cashflow />
      </ProtectedRoute>
       }
    />

      {/* Controlling (Alex-Modul 2) */}
      <Route
        path="/controlling"
        element={
          <ProtectedRoute>
            <Controlling />
          </ProtectedRoute>
        }
      />

      {/* Supervisor-Panel: Nur für Supervisor + Admin */}
      <Route
        path="/supervisor"
        element={
          <PrivateRoute roles={['Supervisor', 'Admin']}>
            <SupervisorPanel />
          </PrivateRoute>
        }
      />

      {/* Admin-Panel: Nur für Admin */}
      <Route
        path="/admin"
        element={
          <PrivateRoute roles={['Admin']}>
            <AdminPanel />
          </PrivateRoute>
        }
      />

      {/* Kein Zugriff */}
      <Route path="/forbidden" element={<Forbidden />} />

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}

export default App;
