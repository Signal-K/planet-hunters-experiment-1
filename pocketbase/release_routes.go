package main

import (
	"strings"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

const releaseRouteMessage = "Asteroid and outer-system travel is locked in this release."

// Match web/lib/inner-system.ts. Earth-orbit instruments and near-Earth
// shower missions observe the named subjects without travelling to them.
func releasePhysicalDestination(id string) bool {
	switch id {
	case "moon", "mercury", "venus", "mars", "earth", "earth-orbit":
		return true
	default:
		return strings.HasPrefix(id, "earth-orbit-") || strings.HasSuffix(id, "-shower-field")
	}
}

// Record request hooks protect new API writes, not historic rows or
// administrative migrations. An existing forbidden receipt can be abandoned
// explicitly, but not progressed or completed.
func registerReleaseRouteGuards(app core.App) {
	app.OnRecordCreateRequest("mission_runs", "mission_log").BindFunc(func(e *core.RecordRequestEvent) error {
		if !releasePhysicalDestination(e.Record.GetString("target_id")) {
			return apis.NewForbiddenError(releaseRouteMessage, nil)
		}
		return e.Next()
	})
	app.OnRecordUpdateRequest("mission_runs").BindFunc(func(e *core.RecordRequestEvent) error {
		originalTarget := e.Record.Original().GetString("target_id")
		target := e.Record.GetString("target_id")
		if !releasePhysicalDestination(originalTarget) || !releasePhysicalDestination(target) {
			if originalTarget != target || e.Record.GetString("status") != "abandoned" || e.Record.GetFloat("payout_francs") != e.Record.Original().GetFloat("payout_francs") {
				return apis.NewForbiddenError(releaseRouteMessage, nil)
			}
		}
		return e.Next()
	})
}

const physicalAnomalyMiningEnabled = false
