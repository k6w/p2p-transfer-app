import path from 'path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Link previews need an absolute image address, which only the deployer knows.
  const site = (loadEnv(mode, __dirname).VITE_SITE_URL ?? '').replace(/\/$/, '')
  return {
    plugins: [react(), { name: 'site-url', transformIndexHtml: html => html.replaceAll('%SITE_URL%', site) }],
    resolve: { alias: { '@': path.resolve(__dirname, './src') } },
    server: { port: 5173, host: true },
  }
})
