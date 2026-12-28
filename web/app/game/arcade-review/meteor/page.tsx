import {notFound} from 'next/navigation'
import {ARCADE_REVIEW_SCOPE as scope,arcadeReviewEnabled} from '@/lib/arcade-review-scope'
import PracticeShower from '../../practice-shower/PracticeShower'
export const dynamic='force-dynamic'
export default function MeteorReview(){
  if(!arcadeReviewEnabled(process.env.LANDNAM_ARCADE_REVIEW))notFound()
  return <PracticeShower exitHref={scope.entry} sandboxHref={scope.sandbox.route}/>
}
