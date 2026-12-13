export function demoConfig(_env: NodeJS.ProcessEnv): {
  url: string;
  email: string;
  password: string;
} {
  void _env;
  throw new Error('Demo provisioning is disabled.');
}
