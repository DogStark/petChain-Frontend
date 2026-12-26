import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import TestnetFaucetButton from '../TestnetFaucetButton';

const ENV_VAR = 'NEXT_PUBLIC_STELLAR_NETWORK';

describe('TestnetFaucetButton', () => {
  const original = process.env[ENV_VAR];

  afterEach(() => {
    if (original === undefined) delete process.env[ENV_VAR];
    else process.env[ENV_VAR] = original;
  });

  it('is hidden when the app targets mainnet', () => {
    process.env[ENV_VAR] = 'mainnet';
    const { container } = render(<TestnetFaucetButton onFund={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is hidden for the "public" spelling of mainnet', () => {
    process.env[ENV_VAR] = 'public';
    const { container } = render(<TestnetFaucetButton onFund={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('funds the account on testnet and confirms once the balance refreshed', async () => {
    process.env[ENV_VAR] = 'testnet';
    const onFund = jest.fn().mockResolvedValue(undefined);
    render(<TestnetFaucetButton onFund={onFund} />);

    await userEvent.click(screen.getByRole('button', { name: /fund with testnet xlm/i }));

    expect(onFund).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('status')).toHaveTextContent(/10,000 testnet XLM/);
  });

  it('shows an error state when Friendbot is unavailable', async () => {
    process.env[ENV_VAR] = 'testnet';
    const onFund = jest
      .fn()
      .mockRejectedValue(new Error('Friendbot is unavailable right now. Please try again later.'));
    render(<TestnetFaucetButton onFund={onFund} />);

    await userEvent.click(screen.getByRole('button', { name: /fund with testnet xlm/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/friendbot is unavailable/i);
    await waitFor(() => expect(screen.getByRole('button', { name: /fund with testnet xlm/i })).toBeEnabled());
  });
});
