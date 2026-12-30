import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function cspPlugin(): Plugin {
  return {
    name: 'zentra-csp',
    transformIndexHtml(html, ctx) {
      const csp = ctx.server
        ? "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: http:; font-src 'self' data:; connect-src 'self' ws: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'self'; form-action 'self';"
        : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: http:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";
      const metaTag = `    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n`;
      return html.replace('</head>', `${metaTag}  </head>`);
    },
  };
}

// https://vitejs.dev/config
export default defineConfig({
  plugins: [react(), cspPlugin()],
});
