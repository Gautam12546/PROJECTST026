export const homeFor = (role) =>
  role === 'owner' ? '/owner/dashboard' : role === 'admin' ? '/admin' : '/customer/dashboard'
