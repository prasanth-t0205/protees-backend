import { cron, CronExpression } from 'exisjs/cron'
import { listAllReferencedMediaUrls } from '../common/utils/media-cleanup'
import { expireStalePendingOrders } from '../http/orders/fulfillment.service'
import { cleanupOrphanUploads } from '../http/uploads/service'

export default cron({
  name: 'order-expiry-cleanup',
  schedule: CronExpression.EVERY_HOUR,
  timezone: 'UTC',
  preventOverlap: true,
  async run({ log }) {
    const expiredCount = await expireStalePendingOrders()
    const referencedUrls = await listAllReferencedMediaUrls()
    const removedUploads = await cleanupOrphanUploads(referencedUrls)
    log.info(
      `Expired ${expiredCount} stale Pending Chat order(s); cleaned ${removedUploads} orphan upload(s)`
    )
  },
})
