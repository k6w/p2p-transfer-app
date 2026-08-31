import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Github, Radio } from 'lucide-react';
import { HomePage } from './pages/HomePage';
import { ReceivePage } from './pages/ReceivePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { Toaster } from '@/components/ui/sonner';
import { ThemeProvider } from '@/components/theme-provider';
import { ThemeToggle } from '@/components/theme-toggle';

function Shell() {
  return <div className="app-shell min-h-screen">
    <header className="site-header">
      <Link to="/" className="brand"><span className="brand-mark"><Radio /></span>beam <small>P2P</small></Link>
      <div className="header-actions"><span className="privacy-pill"><i /> Files stay on your devices</span><a href="https://github.com/k6w/p2p-transfer-app" aria-label="GitHub"><Github /></a><ThemeToggle /></div>
    </header>
    <main><Routes><Route path="/" element={<HomePage />} /><Route path="/receive/:roomId" element={<ReceivePage />} /><Route path="*" element={<NotFoundPage />} /></Routes></main>
    <footer><span>Private by design. Powered by WebRTC.</span><span>No uploads · No accounts · Open source</span></footer>
    <Toaster richColors position="bottom-center" />
  </div>;
}

export default function App() {
  return <ThemeProvider defaultTheme="dark" storageKey="beam-theme"><BrowserRouter><Shell /></BrowserRouter></ThemeProvider>;
}
