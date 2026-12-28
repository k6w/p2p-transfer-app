import { IconContext } from '@phosphor-icons/react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ReceivePage } from './pages/ReceivePage';

export default function App() {
  return <IconContext.Provider value={{ size: 18, weight: 'bold', 'aria-hidden': true }}><BrowserRouter><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/receive/:roomId" element={<ReceivePage />} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes></BrowserRouter></IconContext.Provider>;
}
