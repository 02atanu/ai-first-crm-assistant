import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Required to expose the Vite development server outside the Docker container
    host: '0.0.0.0', 
    
    // Explicitly set port 3000 to match our docker-compose port mapping
    port: 3000,      
    
    // Enables polling so hot module replacement (HMR) triggers immediately when files are saved
    watch: {
      usePolling: true, 
    },
  },
});