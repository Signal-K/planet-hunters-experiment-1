package main

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	_ "github.com/pocketbase/pocketbase/migrations"
)

func TestSiteDeedPricesMatchPublishedOffers(t *testing.T) {
	want := map[string]int{
		"moon-south-pole": 4_000_000,
		"mars-arcadia":    5_500_000,
		"europa-chaos":    7_500_000,
	}
	if len(siteDeedPrices) != len(want) {
		t.Fatalf("site deed catalogue has %d entries; want %d", len(siteDeedPrices), len(want))
	}
	for siteID, price := range want {
		if got := siteDeedPrices[siteID]; got != price {
			t.Errorf("%s price = %d; want %d", siteID, got, price)
		}
	}
}

func seedFrancs(t *testing.T, app core.App, user string, francs float64) {
	t.Helper()
	col, err := app.FindCollectionByNameOrId("game_states")
	if err != nil {
		t.Fatal(err)
	}
	r := core.NewRecord(col)
	r.Set("user", user)
	r.Set("state", map[string]any{"player": map[string]any{"francs": francs}})
	if err := app.Save(r); err != nil {
		t.Fatal(err)
	}
}

func francsOf(t *testing.T, app core.App, user string) float64 {
	t.Helper()
	r, err := app.FindFirstRecordByFilter("game_states", "user = {:user}", dbx.Params{"user": user})
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(r.GetRaw("state"))
	var s map[string]any
	_ = json.Unmarshal(raw, &s)
	return s["player"].(map[string]any)["francs"].(float64)
}

// strikeThrice plays the beam: start the sweep once the ship is back, then
// land three strikes in the centre of the pass (600ms into each 2s sweep).
func strikeThrice(t *testing.T, app core.App, user, claim string, arrival time.Time) {
	t.Helper()
	if _, err := strikeAnomaly(app, user, claim, arrival); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 3; i++ {
		if _, err := strikeAnomaly(app, user, claim, arrival.Add(time.Duration(2000*i+1000)*time.Millisecond)); err != nil {
			t.Fatal(err)
		}
	}
}

func TestAnomalyReservationsAndPayout(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureAnomalies(app); err != nil {
		t.Fatal(err)
	}
	seedFrancs(t, app, "a", 50)
	seedFrancs(t, app, "b", 0)
	now := time.Now()
	target, err := spawnAnomaly(app, "asteroid", now, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	a, err := reserveAnomaly(app, "a", target.Id, now)
	if err != nil {
		t.Fatal(err)
	}
	again, err := reserveAnomaly(app, "a", target.Id, now)
	if err != nil || again.Id != a.Id {
		t.Fatalf("duplicate claim: %v", err)
	}
	if _, err = reserveAnomaly(app, "b", target.Id, now); err != nil {
		t.Fatal(err)
	}
	if left, _ := app.FindRecordById(timedTargetCollection, target.Id); left.GetInt("left") != 0 {
		t.Fatalf("share not reserved: %d left", left.GetInt("left"))
	}
	if _, err = reserveAnomaly(app, "c", target.Id, now); err == nil {
		t.Fatal("oversold target")
	}
	if _, err = collectAnomaly(app, "b", a.Id, now.Add(time.Hour), 0); err == nil {
		t.Fatal("collected another pilot's claim")
	}
	if _, err = collectAnomaly(app, "a", a.Id, now, 0); err == nil {
		t.Fatal("collected before arrival")
	}
	if francsOf(t, app, "a") != 50 {
		t.Fatal("paid before arrival")
	}
	completion := now.Add(2 * time.Hour) // target expired; reserved share still belongs to pilot.
	if _, err = strikeAnomaly(app, "a", a.Id, now); err == nil {
		t.Fatal("struck before arrival")
	}
	if _, err = collectAnomaly(app, "a", a.Id, completion, 0); err == nil {
		t.Fatal("collected without three strikes")
	}
	strikeThrice(t, app, "a", a.Id, now.Add(11*time.Minute))
	// Nine samples are claimed; five count. A repeat collect cannot change what was paid.
	want := anomalyPayoutFrancs["asteroid"] + anomalyMaxSamples*anomalySampleBonus
	for i, claimed := range []int{9, 0} {
		receipt, err := collectAnomaly(app, "a", a.Id, completion, claimed)
		if err != nil {
			t.Fatalf("collect %d: %v", i, err)
		}
		if receipt["francs"] != want || receipt["mineral"] != "iron" {
			t.Fatalf("receipt: %v", receipt)
		}
	}
	if got := francsOf(t, app, "a"); got != 50+float64(want) {
		t.Fatalf("paid %v; want one flat payout", got)
	}
	totals, err := miningTreasury(app, passportWeekKey(completion))
	if err != nil || totals["iron"] != 10 {
		t.Fatalf("weekly totals: %v %v", totals, err)
	}
}

// A lost response and an older device save must not erase or duplicate a payout.
func TestAnomalyPayoutRecordsLedgerOnce(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureAnomalies(app); err != nil {
		t.Fatal(err)
	}
	seedFrancs(t, app, "pilot", 50)
	state, err := app.FindFirstRecordByFilter("game_states", "user = {:user}", dbx.Params{"user": "pilot"})
	if err != nil {
		t.Fatal(err)
	}
	state.Set("state", map[string]any{"player": map[string]any{"francs": 50}, "syncLedger": map[string]any{"v": 1, "base": map[string]any{"francs": 50}, "devices": map[string]any{}, "version": 2}})
	if err := app.Save(state); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	target, err := spawnAnomaly(app, "asteroid", now, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	claim, err := reserveAnomaly(app, "pilot", target.Id, now)
	if err != nil {
		t.Fatal(err)
	}
	arrival := now.Add(11 * time.Minute)
	strikeThrice(t, app, "pilot", claim.Id, arrival)
	for _, samples := range []int{2, 0} {
		receipt, err := collectAnomaly(app, "pilot", claim.Id, arrival.Add(time.Minute), samples)
		if err != nil {
			t.Fatal(err)
		}
		saved, ok := receipt["savedState"].(map[string]any)
		if !ok {
			t.Fatal("retry did not return authoritative save")
		}
		ledger := saved["syncLedger"].(map[string]any)
		devices := ledger["devices"].(map[string]any)
		entry := devices["server:anomaly:"+claim.Id].(map[string]any)
		if len(devices) != 1 || entry["plus"].(map[string]any)["francs"] != float64(170) {
			t.Fatalf("incorrect payout ledger: %v", devices)
		}
	}
	if got := francsOf(t, app, "pilot"); got != 220 {
		t.Fatalf("retry paid twice: %v", got)
	}
}

func TestAnomalyLegacyClientDoesNotGetServerLedgerCredit(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureAnomalies(app); err != nil {
		t.Fatal(err)
	}
	seedFrancs(t, app, "legacy", 50)
	now := time.Now()
	target, err := spawnAnomaly(app, "comet", now, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	claim, err := reserveAnomaly(app, "legacy", target.Id, now)
	if err != nil {
		t.Fatal(err)
	}
	arrival := now.Add(6 * time.Minute)
	strikeThrice(t, app, "legacy", claim.Id, arrival)
	receipt, err := collectAnomalyWithLedger(app, "legacy", claim.Id, arrival.Add(time.Minute), 0, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := receipt["savedState"]; ok {
		t.Fatal("legacy client would double credit")
	}
}

func TestTimedFlightsAreIsolated(t *testing.T) {
	app := newLedgerTestApp(t)
	shared := core.NewBaseCollection("anomalies")
	if err := app.Save(shared); err != nil {
		t.Fatal(err)
	}
	if err := ensureAnomalies(app); err != nil {
		t.Fatal(err)
	}
	c, err := app.FindCollectionByNameOrId(timedTargetCollection)
	if err != nil {
		t.Fatal(err)
	}
	if c.ListRule != nil || c.CreateRule != nil || c.UpdateRule != nil || c.DeleteRule != nil {
		t.Fatal("collection must remain locked")
	}
	now := time.Now()
	target, err := spawnAnomaly(app, "comet", now, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = reserveAnomaly(app, "pilot-a", target.Id, now); err != nil {
		t.Fatal(err)
	}
	if _, err = reserveAnomaly(app, "pilot-b", target.Id, now); err != nil {
		t.Fatal(err)
	}
	targets, claims, err := listTimedFlights(app, "pilot-a", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(targets) != 0 || len(claims) != 1 || claims[0].GetString("user") != "pilot-a" {
		t.Fatalf("unexpected targets or claims: %d %v", len(targets), claims)
	}
	shared, err = app.FindCollectionByNameOrId("anomalies")
	if err != nil || shared.ListRule != nil {
		t.Fatal("shared collection was changed")
	}
}

func TestAnomalySpawnAndExpiry(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureAnomalies(app); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	target, err := spawnAnomaly(app, "comet", now, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if target.GetInt("capacity") < 2 {
		t.Fatal("not shared")
	}
	if _, err = reserveAnomaly(app, "a", target.Id, now.Add(2*time.Second)); err == nil {
		t.Fatal("reserved expired target")
	}
	next, err := spawnAnomaly(app, "asteroid", now.Add(2*time.Second), asteroidWindow)
	if err != nil {
		t.Fatal(err)
	}
	if next.GetInt("slot") != target.GetInt("slot") {
		t.Fatal("expired slot not reused")
	}
}

func TestCometHaulIsHydrogen(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureAnomalies(app); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	target, err := spawnAnomaly(app, "comet", now, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	seedFrancs(t, app, "pilot", 0)
	claim, err := reserveAnomaly(app, "pilot", target.Id, now)
	if err != nil {
		t.Fatal(err)
	}
	strikeThrice(t, app, "pilot", claim.Id, now.Add(6*time.Minute))
	if _, err = collectAnomaly(app, "pilot", claim.Id, now.Add(8*time.Minute), 0); err != nil {
		t.Fatal(err)
	}
	totals, err := miningTreasury(app, passportWeekKey(now.Add(6*time.Minute)))
	if err != nil || totals["hydrogen"] != 10 || totals["iron"] != 0 {
		t.Fatalf("wrong gas haul: %v %v", totals, err)
	}
}
