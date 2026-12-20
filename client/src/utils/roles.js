const STAFF_PATHS = {
  Manager: ['/owner/dashboard', '/owner/orders', '/owner/menu', '/owner/analytics', '/owner/qr', '/owner/restaurant'],
  Kitchen: ['/owner/orders'],
  Floor: ['/owner/orders'],
}

export const staffCanAccessPath = (staffRole, pathname) =>
  Boolean(STAFF_PATHS[staffRole]?.includes(pathname))

export const homeFor = (role, staffRole) =>
  role === 'owner' ? '/owner/dashboard'
    : role === 'admin' ? '/admin'
      : role === 'staff' ? staffRole === 'Manager' ? '/owner/dashboard' : '/owner/orders'
        : '/customer/dashboard'
