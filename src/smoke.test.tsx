import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('smoke', () => {
  it('sends a visitor without a session to the sign-in screen', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Sign in to TeleEye' })).toBeInTheDocument();
  });
});
