export function getNotificationPath(notification) {
  const data = notification?.data && typeof notification.data === 'object' ? notification.data : {}
  const internalPath = data.path || data.url || data.route
  if (typeof internalPath === 'string' && internalPath.startsWith('/') && !internalPath.startsWith('//')) return internalPath

  const listingId = data.listing_id || data.item_id
  const transactionId = data.transaction_id || data.tx_id
  const otherUserId = data.sender_id || data.other_user_id || data.user_id
  switch (notification?.type) {
    case 'lostfound_match':
    case 'lost_found_match':
      return listingId ? `/lost-found?item=${encodeURIComponent(listingId)}` : '/lost-found'
    case 'new_message':
      return otherUserId
        ? `/workspace?other=${encodeURIComponent(otherUserId)}${transactionId ? `&tx=${encodeURIComponent(transactionId)}` : ''}`
        : '/chat'
    case 'transaction_complete':
    case 'funds_released':
    case 'payment_locked':
    case 'purchase_started':
    case 'purchase_request':
    case 'order_processing':
      return transactionId ? `/safe-swap?tx=${encodeURIComponent(transactionId)}` : '/safe-swap'
    case 'class_alert':
    case 'class_reminder':
      return '/timetable'
    case 'credit_topup':
      return '/wallet'
    case 'badge_earned':
      return '/profile'
    default:
      return listingId ? `/marketplace/${encodeURIComponent(listingId)}` : transactionId ? `/safe-swap?tx=${encodeURIComponent(transactionId)}` : '/notifications'
  }
}
