import {test,expect} from '@playwright/test';
test('testnet-mode browser uses x402 with isolated SDK and facilitator fixtures',async({page})=>{
 await page.goto('http://127.0.0.1:4176');await expect(page.getByText('Hedera testnet · HTS payments')).toBeVisible();
 await page.getByRole('button',{name:'Request 0.20 quote'}).click();
 const approve=async()=>{await page.getByRole('button',{name:'Approve as A'}).click();await page.getByRole('button',{name:'Approve as B'}).click();};
 await approve();await expect(page.getByText('Hedera testnet receipt')).toBeVisible();
 await expect(page.getByRole('link',{name:'View on HashScan'})).toHaveAttribute('href',/^https:\/\/hashscan.io\/testnet\/transaction\/0\.0\.1004-/);
 await page.reload();await expect(page.getByText('Hedera testnet receipt')).toBeVisible();
 await page.getByRole('button',{name:'Request 0.10 quote'}).click();await approve();
 await expect(page.getByRole('status')).toContainText('Short by 0.03. Signer calls: 0.');
});
