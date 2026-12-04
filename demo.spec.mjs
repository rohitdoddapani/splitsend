import {test,expect} from '@playwright/test';
test('two approvals settle once, follow-up is blocked, refresh preserves receipt',async({page})=>{
 await page.goto('http://127.0.0.1:4174');await page.getByRole('button',{name:'Request 0.20 quote'}).click();
 await page.getByRole('button',{name:'Approve as A'}).click();await expect(page.getByText('A approved')).toBeDisabled();
 await page.getByRole('button',{name:'Approve as B'}).click();await expect(page.getByText('Simulated receipt')).toBeVisible();
 await page.reload();await expect(page.getByText('Mira — Draft the launch checklist by Friday.')).toBeVisible();
 await page.getByRole('button',{name:'Request 0.10 quote'}).click();await page.getByRole('button',{name:'Approve as A'}).click();await page.getByRole('button',{name:'Approve as B'}).click();
 await expect(page.getByRole('status')).toContainText('Contributor A has 0.04 and owes 0.07. Short by 0.03. Signer calls: 0.');
 await expect(page.getByText('Simulated receipt')).toHaveCount(1);
});
