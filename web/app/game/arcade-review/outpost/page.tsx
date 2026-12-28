import {notFound} from 'next/navigation'
import {arcadeReviewEnabled} from '@/lib/arcade-review-scope'
import ArcadeOutpost from './ArcadeOutpost'
export const dynamic='force-dynamic'
export default function OutpostReview(){
  if(!arcadeReviewEnabled(process.env.LANDNAM_ARCADE_REVIEW))notFound()
  return <ArcadeOutpost/>
}
