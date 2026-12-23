import { EnvironmentScreen } from './EnvironmentScreen';
import { useEnvironment } from './useEnvironment';

export function App() {
  const environment = useEnvironment();
  return <EnvironmentScreen {...environment} />;
}
