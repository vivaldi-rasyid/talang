import '@fontsource-variable/funnel-display';
import '@fontsource-variable/funnel-sans';
import './style.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { ApiError } from './api.ts';
import { Shell } from './shell.tsx';
import { useWords } from './lang.tsx';
import { Home } from './pages/home.tsx';
import { NotFound } from './pages/not-found.tsx';

const Overview = lazy(() => import('./pages/overview.tsx'));
const Invoices = lazy(() => import('./pages/invoices.tsx'));
const InvoiceEditor = lazy(() => import('./pages/invoice-editor.tsx'));
const Invoice = lazy(() => import('./pages/invoice.tsx'));
const Pay = lazy(() => import('./pages/pay.tsx'));
const PayRun = lazy(() => import('./pages/pay-run.tsx'));
const Hours = lazy(() => import('./pages/hours.tsx'));
const Books = lazy(() => import('./pages/books.tsx'));
const Status = lazy(() => import('./pages/status.tsx'));
const Settings = lazy(() => import('./pages/settings.tsx'));
const Customer = lazy(() => import('./pages/customer.tsx'));
const Reference = lazy(() => import('./pages/reference.tsx'));

const queries = new QueryClient({
  defaultOptions: { queries: { staleTime: 2000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } },
});

const Loader = () => <p className="loading" role="status">{useWords().loading}</p>;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queries}>
      <BrowserRouter>
        <Suspense fallback={<Loader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/pay/:token" element={<Customer />} />
            <Route path="/api-reference" element={<Reference />} />
            <Route path="/app" element={<Shell />}>
              <Route index element={<Overview />} />
              <Route path="invoices" element={<Invoices />} />
              <Route path="invoices/new" element={<InvoiceEditor />} />
              <Route path="invoices/:id" element={<Invoice />} />
              <Route path="invoices/:id/edit" element={<InvoiceEditor />} />
              <Route path="pay" element={<Pay />} />
              <Route path="pay/:id" element={<PayRun />} />
              <Route path="hours" element={<Hours />} />
              <Route path="books" element={<Books />} />
              <Route path="status" element={<Status />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
