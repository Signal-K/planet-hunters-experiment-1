import {notFound} from 'next/navigation'
import {arcadeReviewEnabled} from '@/lib/arcade-review-scope'
import RelayExpedition from './RelayExpedition'
export const dynamic='force-dynamic'
export default function RelayReview(){
 if(!arcadeReviewEnabled(process.env.LANDNAM_ARCADE_REVIEW))notFound()
 return <RelayExpedition/>
}
