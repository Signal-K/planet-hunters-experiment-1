/** Local, reversible review release. It is NOT a live catalog/save migration. */
export const ARCADE_REVIEW_SCOPE={
  entry:'/game/arcade-review',
  legacy:'/game',
  challenges:[{id:'meteor-catch',title:'Meteor catch',route:'/game/arcade-review/meteor',goal:'Catch 5 fragments in 75 seconds'},{id:'lunar-relay',title:'Lunar relay',route:'/game/arcade-review/relay',goal:'Deploy at the relay zone'}],
  sandbox:{title:'Your outpost',route:'/game/arcade-review/outpost'},
  parked:[
    {family:'Rocket assembly / multi-leg logistics',routes:['/game/fab','/game/hangar','/game/rocket-buy','/game/targets','/game/flight','/game/landing','/game/delivery','/game/debrief'],systems:['MissionOperationRoutes','authored-missions transport sequence','mission planner','stage reuse'],reason:'Long dependency-heavy onboarding, flight and settlement chains.'},
    {family:'Client, free mining, rover and inventory operations',routes:['/game/missions','/game/mining','/game/surface-silo','/game/practice-mining'],systems:['IdleClientMining','SolarMiningPreview','MiningSettlementSystem'],reason:'Park as arcade mission families; saved original fields remain accessible in legacy.'},
    {family:'Scanner, probes and advanced citizen science',routes:['/game/tess-discovery','/game/hub'],systems:['planet-scan-satellite','transit-telescope','orbiter/lander/probe/survey','legacy instrument screens'],reason:'Keep discovery and classified evidence separate until individually playable.'},
    {family:'Remote / out-of-range travel',routes:['/game/targets','/game/flight'],systems:['inner-system releaseRouteAllowed','runtimeCatalog'],reason:'Existing release-region lock remains unchanged; no route or save expansion.'},
    {family:'Deep construction / economy',routes:['/game/hub','/game/surface-silo'],systems:['PlayerOutpostField','construction kits','market/refinery/retired build'],reason:'Keep existing structures and records; review only shows one earned local module.'},
  ]
} as const
export function arcadeReviewEnabled(value:string|undefined):boolean{return value==='1'}
export function arcadeReviewRouteAllowed(path:string):boolean{
  return path===ARCADE_REVIEW_SCOPE.entry||path===ARCADE_REVIEW_SCOPE.sandbox.route||ARCADE_REVIEW_SCOPE.challenges.some(m=>m.route===path)
}
