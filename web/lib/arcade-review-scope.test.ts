import {describe,expect,it} from 'vitest'
import {ARCADE_REVIEW_SCOPE as scope,arcadeReviewEnabled,arcadeReviewRouteAllowed} from './arcade-review-scope'
describe('arcade review release',()=>{
  it('is opt-in and leaves default entry unchanged',()=>{
    expect(arcadeReviewEnabled(undefined)).toBe(false)
    expect(arcadeReviewEnabled('0')).toBe(false)
    expect(arcadeReviewEnabled('true')).toBe(false)
    expect(arcadeReviewEnabled('1')).toBe(true)
  })
  it('only exposes the short practice challenges and passive outpost',()=>{
    expect(scope.challenges.map(x=>x.id)).toEqual(['meteor-catch','lunar-relay'])
    expect(arcadeReviewRouteAllowed(scope.entry)).toBe(true)
    for(const c of scope.challenges)expect(arcadeReviewRouteAllowed(c.route)).toBe(true)
    expect(arcadeReviewRouteAllowed(scope.sandbox.route)).toBe(true)
    for(const family of scope.parked)for(const path of family.routes)expect(arcadeReviewRouteAllowed(path)).toBe(false)
    expect(scope.legacy).toBe('/game')
    expect(arcadeReviewRouteAllowed(scope.legacy)).toBe(false)
  })
})
