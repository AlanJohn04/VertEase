const PORT = '3000';
const DEFAULT_IP = '192.168.1.34'; // Default fallback for physical mobile devices

const getApiBaseUrl = () => {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }

  try {
    const { Platform } = require('react-native');
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.location) {
        const host = window.location.hostname;
        if (host === 'localhost' || host === '127.0.0.1') {
          return `http://${host}:${PORT}/api`;
        }
        // On deployed HTTPS domains (e.g., Vercel), use same-origin /api to avoid CORS/mixed-content blocks.
        // Set EXPO_PUBLIC_API_URL in your hosting environment if the backend is hosted on a separate domain.
        return `${window.location.origin}/api`;
      }
      return `http://localhost:${PORT}/api`;
    }
  } catch (e) {
    return `http://localhost:${PORT}/api`;
  }

  return `http://${DEFAULT_IP}:${PORT}/api`;
};

export const API_BASE_URL = getApiBaseUrl();

console.log(`Backend API configured at: ${API_BASE_URL}`);
