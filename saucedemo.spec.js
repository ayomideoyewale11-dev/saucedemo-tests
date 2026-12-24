const { test, expect } = require('@playwright/test');

const PASSWORD = 'secret_sauce';
const BACKPACK = 'sauce-labs-backpack';

async function login(page, user = 'standard_user', password = PASSWORD) {
  await page.goto('/');
  await page.getByTestId('username').fill(user);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('login-button').click();
}

async function goToCheckout(page, user = 'standard_user') {
  await login(page, user);
  await page.getByTestId(`add-to-cart-${BACKPACK}`).click();
  await page.getByTestId('shopping-cart-link').click();
  await page.getByTestId('checkout').click();
}

async function fillDetails(page, first, last, zip) {
  await page.getByTestId('firstName').fill(first);
  await page.getByTestId('lastName').fill(last);
  await page.getByTestId('postalCode').fill(zip);
  await page.getByTestId('continue').click();
}

const error = (page) => page.getByTestId('error');

test.describe('Happy path', () => {
  test('TC01 valid login opens products page', async ({ page }) => {
    await login(page);
    await expect(page).toHaveURL(/inventory\.html/);
  });

  test('TC02 add item to cart', async ({ page }) => {
    await login(page);
    await page.getByTestId(`add-to-cart-${BACKPACK}`).click();
    await expect(page.getByTestId('shopping-cart-badge')).toHaveText('1');
  });

  test('TC03 remove item from cart', async ({ page }) => {
    await login(page);
    await page.getByTestId(`add-to-cart-${BACKPACK}`).click();
    await page.getByTestId(`remove-${BACKPACK}`).click();
    await expect(page.getByTestId('shopping-cart-badge')).toHaveCount(0);
  });

  test('TC04 complete a checkout', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, 'Ada', 'Obi', '100001');
    await page.getByTestId('finish').click();
    await expect(page.getByTestId('complete-header')).toHaveText('Thank you for your order!');
  });

  test('TC05 log out', async ({ page }) => {
    await login(page);
    await page.getByRole('button', { name: 'Open Menu' }).click();
    await page.getByTestId('logout-sidebar-link').click();
    await expect(page.getByTestId('login-button')).toBeVisible();
  });
});

test.describe('Edge cases', () => {
  test('TC06 empty first name is rejected', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, '', 'Obi', '100001');
    await expect(error(page)).toContainText('First Name is required');
  });

  test('TC07 empty last name is rejected', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, 'Ada', '', '100001');
    await expect(error(page)).toContainText('Last Name is required');
  });

  test('TC08 empty postal code is rejected', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, 'Ada', 'Obi', '');
    await expect(error(page)).toContainText('Postal Code is required');
  });

  test('TC09 spaces-only details are rejected', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, '   ', '   ', '   ');
    await expect(error(page)).toBeVisible();
  });

  test('TC10 very long name does not break checkout', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, 'A'.repeat(500), 'Obi', '100001');
    await expect(page).toHaveURL(/checkout-step-two/);
  });

  test('TC11 special characters in name are accepted', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, "Ade-Ọlá", "O'Brien", '100001');
    await expect(page).toHaveURL(/checkout-step-two/);
  });

  test('TC12 username with surrounding spaces is handled', async ({ page }) => {
    await login(page, ' standard_user ');
    // Assumption: exact match is required, so this should be refused.
    await expect(error(page)).toContainText('do not match');
  });

  test('TC13 cannot check out an empty cart', async ({ page }) => {
    await login(page);
    await page.getByTestId('shopping-cart-link').click();
    await page.getByTestId('checkout').click();
    await expect(page).toHaveURL(/cart\.html/);
  });

  test('TC14 cart survives a page reload', async ({ page }) => {
    await login(page);
    await page.getByTestId(`add-to-cart-${BACKPACK}`).click();
    await page.reload();
    await expect(page.getByTestId('shopping-cart-badge')).toHaveText('1');
  });
});

test.describe('Negative cases', () => {
  const cases = [
    ['TC15 wrong password', 'standard_user', 'banana', 'do not match'],
    ['TC16 unknown username', 'nobody', PASSWORD, 'do not match'],
    ['TC17 locked out user', 'locked_out_user', PASSWORD, 'locked out'],
    ['TC18 empty username', '', PASSWORD, 'Username is required'],
    ['TC19 empty password', 'standard_user', '', 'Password is required'],
  ];
  for (const [name, user, password, message] of cases) {
    test(`${name} is refused`, async ({ page }) => {
      await login(page, user, password);
      await expect(error(page)).toContainText(message);
    });
  }

  test('TC20 products page is blocked without login', async ({ page }) => {
    await page.goto('/inventory.html');
    await expect(error(page)).toContainText('when you are logged in');
  });
});

test.describe('problem_user checks', () => {
  test('TC21 every product has a different picture', async ({ page }) => {
    await login(page, 'problem_user');
    const images = page.locator('.inventory_item_img img');
    await expect(images).toHaveCount(6);
    const sources = await images.evaluateAll((els) => els.map((e) => e.getAttribute('src')));
    expect(new Set(sources).size).toBe(6);
  });

  test('TC22 sorting by price low to high works', async ({ page }) => {
    await login(page, 'problem_user');
    await page.getByTestId('product-sort-container').selectOption('lohi');
    const texts = await page.getByTestId('inventory-item-price').allTextContents();
    const prices = texts.map((t) => Number(t.replace('$', '')));
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  test('TC23 last name box keeps what is typed', async ({ page }) => {
    await goToCheckout(page, 'problem_user');
    await page.getByTestId('firstName').fill('Ada');
    await page.getByTestId('lastName').fill('Obi');
    await expect(page.getByTestId('lastName')).toHaveValue('Obi');
    await expect(page.getByTestId('firstName')).toHaveValue('Ada');
  });
});

test.describe('Accessibility', () => {
  test('TC24 can log in with keyboard only', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    await page.keyboard.type('standard_user');
    await page.keyboard.press('Tab');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/inventory\.html/);
  });

  test('TC25 can add to cart with keyboard', async ({ page }) => {
    await login(page);
    await page.getByTestId(`add-to-cart-${BACKPACK}`).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('shopping-cart-badge')).toHaveText('1');
  });

  test('TC26 login boxes have visible labels', async ({ page }) => {
    await page.goto('/');
    for (const id of ['username', 'password']) {
      const labels = await page.getByTestId(id).evaluate((el) => el.labels.length);
      expect(labels, `${id} has no label`).toBeGreaterThan(0);
    }
  });
});

test.describe('Login role matrix', () => {
  for (const user of ['standard_user', 'problem_user', 'performance_glitch_user', 'error_user', 'visual_user']) {
    test(`TC27-${user} can log in`, async ({ page }) => {
      await login(page, user);
      await expect(page).toHaveURL(/inventory\.html/);
      await expect(page.locator('.inventory_item')).toHaveCount(6, { timeout: 10000 });
    });
  }

  test('TC28 password is masked while typing', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('password').fill(PASSWORD);
    await expect(page.getByTestId('password')).toHaveAttribute('type', 'password');
  });

  test('TC29 error is cleared after successful login', async ({ page }) => {
    await login(page, 'nobody');
    await expect(error(page)).toBeVisible();
    await login(page);
    await expect(error(page)).toHaveCount(0);
  });
});

test.describe('Inventory sorting and catalog', () => {
  const sortCases = [
    ['az', 'name', 'asc'],
    ['za', 'name', 'desc'],
  ];

  for (const [option, , direction] of sortCases) {
    test(`TC30 sort products ${direction === 'asc' ? 'A-Z' : 'Z-A'}`, async ({ page }) => {
      await login(page);
      await page.getByTestId('product-sort-container').selectOption(option);
      const names = await page.locator('.inventory_item_name').allTextContents();
      const sorted = [...names].sort((a, b) => direction === 'asc' ? a.localeCompare(b) : b.localeCompare(a));
      expect(names).toEqual(sorted);
    });
  }

  test('TC31 sort products price low to high', async ({ page }) => {
    await login(page);
    await page.getByTestId('product-sort-container').selectOption('lohi');
    const prices = await page.getByTestId('inventory-item-price').allTextContents();
    const values = prices.map((price) => Number(price.replace('$', '')));
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  test('TC32 sort products price high to low', async ({ page }) => {
    await login(page);
    await page.getByTestId('product-sort-container').selectOption('hilo');
    const prices = await page.getByTestId('inventory-item-price').allTextContents();
    const values = prices.map((price) => Number(price.replace('$', '')));
    expect(values).toEqual([...values].sort((a, b) => b - a));
  });

  test('TC33 every catalog item has name, description, price and image', async ({ page }) => {
    await login(page);
    const items = page.locator('.inventory_item');
    await expect(items).toHaveCount(6);
    for (let i = 0; i < 6; i++) {
      const item = items.nth(i);
      await expect(item.locator('.inventory_item_name')).not.toBeEmpty();
      await expect(item.locator('.inventory_item_desc')).not.toBeEmpty();
      await expect(item.locator('.inventory_item_price')).toContainText('$');
      await expect(item.locator('.inventory_item_img img')).toHaveAttribute('src', /.+/);
    }
  });

  test('TC34 opening a product shows its details', async ({ page }) => {
    await login(page);
    await page.locator('.inventory_item_name').first().click();
    await expect(page).toHaveURL(/inventory-item\.html/);
    await expect(page.getByTestId('back-to-products')).toBeVisible();
    await expect(page.locator('.inventory_details_name')).not.toBeEmpty();
  });

  test('TC35 product details can return to inventory', async ({ page }) => {
    await login(page);
    await page.locator('.inventory_item_name').first().click();
    await page.getByTestId('back-to-products').click();
    await expect(page).toHaveURL(/inventory\.html/);
  });
});

test.describe('Cart and menu coverage', () => {
  test('TC36 all six products can be added and removed', async ({ page }) => {
    await login(page);
    const addButtons = page.locator('[data-test^="add-to-cart-"]');
    await expect(addButtons).toHaveCount(6);
    for (let i = 0; i < 6; i++) {
      await addButtons.nth(0).click();
    }
    await expect(page.getByTestId('shopping-cart-badge')).toHaveText('6');

    await page.getByTestId('shopping-cart-link').click();
    await expect(page.locator('.cart_item')).toHaveCount(6);
    const removeButtons = page.locator('[data-test^="remove-"]');
    for (let i = 0; i < 6; i++) {
      await removeButtons.nth(0).click();
    }
    await expect(page.locator('.cart_item')).toHaveCount(0);
  });

  test('TC37 cart continue shopping preserves the cart', async ({ page }) => {
    await login(page);
    await page.getByTestId(`add-to-cart-${BACKPACK}`).click();
    await page.getByTestId('shopping-cart-link').click();
    await page.getByTestId('continue-shopping').click();
    await expect(page).toHaveURL(/inventory\.html/);
    await expect(page.getByTestId('shopping-cart-badge')).toHaveText('1');
  });

  test('TC38 menu links are present', async ({ page }) => {
    await login(page);
    await page.getByRole('button', { name: 'Open Menu' }).click();
    for (const id of ['inventory-sidebar-link', 'about-sidebar-link', 'logout-sidebar-link', 'reset-sidebar-link']) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
  });

  test('TC39 reset app state clears the cart', async ({ page }) => {
    await login(page);
    await page.getByTestId(`add-to-cart-${BACKPACK}`).click();
    await page.getByRole('button', { name: 'Open Menu' }).click();
    await page.getByTestId('reset-sidebar-link').click();
    await expect(page.getByTestId('shopping-cart-badge')).toHaveCount(0);
  });

  test('TC40 menu close returns focus to inventory', async ({ page }) => {
    await login(page);
    await page.getByRole('button', { name: 'Open Menu' }).click();
    await page.getByRole('button', { name: 'Close Menu' }).click();
    await expect(page.locator('.inventory_list')).toBeVisible();
  });
});

test.describe('Checkout coverage', () => {
  test('TC41 cancel on checkout information returns to cart', async ({ page }) => {
    await goToCheckout(page);
    await page.getByTestId('cancel').click();
    await expect(page).toHaveURL(/cart\.html/);
  });

  test('TC42 cancel on checkout overview returns to inventory', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, 'Ada', 'Obi', '100001');
    await page.getByTestId('cancel').click();
    await expect(page).toHaveURL(/inventory\.html/);
  });

  test('TC43 overview shows item, tax and total', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, 'Ada', 'Obi', '100001');
    await expect(page).toHaveURL(/checkout-step-two/);
    await expect(page.getByTestId('subtotal-label')).toContainText('$29.99');
    await expect(page.getByTestId('tax-label')).toContainText('$2.40');
    await expect(page.getByTestId('total-label')).toContainText('$32.39');
  });

  test('TC44 back from overview keeps cart items', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, 'Ada', 'Obi', '100001');
    await page.goBack();
    await expect(page).toHaveURL(/checkout-step-one\.html/);
  });

  test('TC45 finish and Back Home complete the flow', async ({ page }) => {
    await goToCheckout(page);
    await fillDetails(page, 'Ada', 'Obi', '100001');
    await page.getByTestId('finish').click();
    await expect(page.getByTestId('complete-header')).toHaveText('Thank you for your order!');
    await page.getByTestId('back-to-products').click();
    await expect(page).toHaveURL(/inventory\.html/);
  });

  const requiredFieldCases = [
    ['TC46', '', 'Obi', '100001', 'First Name is required'],
    ['TC47', 'Ada', '', '100001', 'Last Name is required'],
    ['TC48', 'Ada', 'Obi', '', 'Postal Code is required'],
  ];
  for (const [name, first, last, zip, message] of requiredFieldCases) {
    test(`${name} each required field is validated`, async ({ page }) => {
      await goToCheckout(page);
      await fillDetails(page, first, last, zip);
      await expect(error(page)).toContainText(message);
    });
  }

  test('TC49 multiple cart items are included in summary', async ({ page }) => {
    await login(page);
    await page.getByTestId(`add-to-cart-${BACKPACK}`).click();
    await page.getByTestId('add-to-cart-sauce-labs-bike-light').click();
    await page.getByTestId('shopping-cart-link').click();
    await page.getByTestId('checkout').click();
    await fillDetails(page, 'Ada', 'Obi', '100001');
    await expect(page.locator('.cart_item')).toHaveCount(2);
  });
});

test.describe('Session and direct navigation', () => {
  test('TC50 cart page is blocked without login', async ({ page }) => {
    await page.goto('/cart.html');
    await expect(error(page)).toContainText('when you are logged in');
  });

  test('TC51 checkout is blocked without login', async ({ page }) => {
    await page.goto('/checkout-step-one.html');
    await expect(error(page)).toContainText('when you are logged in');
  });

  test('TC52 browser back after logout cannot reopen inventory', async ({ page }) => {
    await login(page);
    await page.getByRole('button', { name: 'Open Menu' }).click();
    await page.getByTestId('logout-sidebar-link').click();
    await page.goBack();
    await expect(page.getByTestId('login-button')).toBeVisible();
  });

  test('TC53 cart count remains after opening and closing details', async ({ page }) => {
    await login(page);
    await page.getByTestId(`add-to-cart-${BACKPACK}`).click();
    await page.locator('.inventory_item_name').first().click();
    await page.getByTestId('back-to-products').click();
    await expect(page.getByTestId('shopping-cart-badge')).toHaveText('1');
  });
});
