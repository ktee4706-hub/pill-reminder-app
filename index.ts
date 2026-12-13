import 'react-native-get-random-values';
import { registerRootComponent } from 'expo';
import App from './App';

if (typeof window !== 'undefined' && window.location && window.history?.replaceState) {
  const { pathname, search, hash } = window.location;
  if (pathname === '/' || pathname === '/app/') {
    window.history.replaceState(null, '', `/app${search}${hash}`);
  }
}

registerRootComponent(App);
