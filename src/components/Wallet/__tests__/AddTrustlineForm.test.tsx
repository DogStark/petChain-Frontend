import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import AddTrustlineForm from '../AddTrustlineForm';
import WalletAssetList from '../WalletAssetList';

const ISSUER = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';

describe('AddTrustlineForm (#1650)', () => {
  it('adds a trustline from the wallet UI', async () => {
    const onAdd = jest.fn().mockResolvedValue({});
    render(<AddTrustlineForm onAddTrustline={onAdd} />);

    await userEvent.click(screen.getByRole('button', { name: /add asset/i }));
    await userEvent.type(screen.getByLabelText('Asset code'), 'usdc');
    await userEvent.type(screen.getByLabelText('Issuer'), ISSUER);
    await userEvent.type(screen.getByLabelText('Wallet PIN'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Add trustline' }));

    await waitFor(() => expect(onAdd).toHaveBeenCalledWith('123456', 'USDC', ISSUER));
    expect(await screen.findByRole('status')).toHaveTextContent('Trustline for USDC added.');
  });

  it('validates the issuer before signing', async () => {
    const onAdd = jest.fn();
    render(<AddTrustlineForm onAddTrustline={onAdd} />);

    await userEvent.click(screen.getByRole('button', { name: /add asset/i }));
    await userEvent.type(screen.getByLabelText('Asset code'), 'USDC');
    await userEvent.type(screen.getByLabelText('Issuer'), 'not-a-key');
    await userEvent.type(screen.getByLabelText('Wallet PIN'), '1');
    await userEvent.click(screen.getByRole('button', { name: 'Add trustline' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/valid Stellar public key/);
    expect(onAdd).not.toHaveBeenCalled();
  });
});

describe('WalletAssetList asset details (#1650)', () => {
  it('shows each trustline with code, truncated issuer, logo and approximate USD value', () => {
    render(
      <WalletAssetList
        walletId="wallet-assets"
        network="TESTNET"
        balances={[
          { asset_type: 'native', balance: '100.0000000', fiatValue: 12.5 },
          {
            asset_type: 'credit_alphanum4',
            asset_code: 'USDC',
            asset_issuer: ISSUER,
            balance: '25.0000000',
            fiatValue: 25,
            logoUrl: 'https://circle.example/usdc.png',
          },
        ]}
      />,
    );

    expect(screen.getByText(/USDC · Issuer GA5Z…KZVN/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'USDC logo' })).toHaveAttribute('src', 'https://circle.example/usdc.png');
    expect(screen.getByText(/≈ \$25\.00/)).toBeInTheDocument();
    expect(screen.getByText(/≈ \$12\.50/)).toBeInTheDocument();
  });
});
