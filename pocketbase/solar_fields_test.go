package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/tests"
)

func TestSolarFieldAtomicSaveAndConflict(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	write := solarFieldWrite{Site: "mars:east", OperationID: "operation-one", State: json.RawMessage(`{"coreSnapshot":"terrain","rover":{"cargo":{"iron":1}},"edits":{"1,2,3":0},"structures":[{"id":"a"}]}`)}
	revision, err := saveSolarField(app, "player-a", write)
	if err != nil || revision != 1 {
		t.Fatalf("create: %d %v", revision, err)
	}
	// A lost response may be retried without changing the revision.
	revision, err = saveSolarField(app, "player-a", write)
	if err != nil || revision != 1 {
		t.Fatalf("retry: %d %v", revision, err)
	}
	other := write
	other.OperationID = "operation-two"
	other.State = json.RawMessage(`{"coreSnapshot":"other","rover":{}}`)
	if _, err := saveSolarField(app, "player-a", other); !errors.Is(err, errSolarConflict) {
		t.Fatalf("stale writer: %v", err)
	}
	// Another account has a separate field even at the same site.
	if revision, err := saveSolarField(app, "player-b", other); err != nil || revision != 1 {
		t.Fatalf("other player: %d %v", revision, err)
	}
	other.Revision = 1
	if revision, err := saveSolarField(app, "player-a", other); err != nil || revision != 2 {
		t.Fatalf("update: %d %v", revision, err)
	}
	record, err := solarFieldRecord(app, "player-a", write.Site)
	if err != nil || record.GetInt("revision") != 2 {
		t.Fatalf("read: %v %v", record, err)
	}
	// An old operation id with a changed payload cannot masquerade as a retry.
	other.State = json.RawMessage(`{"coreSnapshot":"tampered","rover":{}}`)
	if _, err := saveSolarField(app, "player-a", other); !errors.Is(err, errSolarConflict) {
		t.Fatalf("changed retry: %v", err)
	}
}

func TestSolarFieldRejectsIncompleteSave(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	write := solarFieldWrite{Site: "mars:east", OperationID: "operation-one", State: json.RawMessage(`{"rover":{}}`)}
	if _, err := saveSolarField(app, "player-a", write); !errors.Is(err, errSolarInvalid) {
		t.Fatalf("incomplete: %v", err)
	}
}

func TestSolarTransferAtomicAndRetry(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	state := json.RawMessage(`{"id":"solar:mars:east","coreSnapshot":"{\"v\":1,\"rover\":{\"cargo\":{\"landnam:iron\":2},\"cargoUsed\":2},\"edits\":{\"1,2,3\":0}}","rover":{"cargo":{"landnam:iron":2},"cargoUsed":2},"edits":{"1,2,3":0}}`)
	write := solarFieldWrite{Site: "solar:mars:east", OperationID: "operation-one", State: state}
	if _, err := saveSolarField(app, "player-a", write); err != nil {
		t.Fatal(err)
	}
	req := solarFieldTransfer{Site: write.Site, Revision: 1, RunID: "mission-run-1"}
	if _, err := transferSolarField(app, "player-a", solarFieldTransfer{Site: write.Site, Revision: 2, RunID: req.RunID}); !errors.Is(err, errSolarConflict) {
		t.Fatalf("stale revision: %v", err)
	}
	receipt, err := transferSolarField(app, "player-a", req)
	if err != nil || receipt.Revision != 2 || receipt.Cargo["landnam:iron"] != 2 {
		t.Fatalf("transfer: %#v %v", receipt, err)
	}
	retry, err := transferSolarField(app, "player-a", req)
	if err != nil || retry.Revision != 2 || retry.Cargo["landnam:iron"] != 2 {
		t.Fatalf("retry: %#v %v", retry, err)
	}
	if _, err := transferSolarField(app, "player-b", req); !errors.Is(err, errSolarConflict) {
		t.Fatalf("other account: %v", err)
	}
	field, err := solarFieldRecord(app, "player-a", write.Site)
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Rover struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
		CoreSnapshot string         `json:"coreSnapshot"`
		Edits        map[string]int `json:"edits"`
	}
	rawState, err := json.Marshal(field.GetRaw("state"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(rawState, &doc); err != nil {
		t.Fatal(err)
	}
	var coreDoc struct {
		Rover struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
		Edits map[string]int `json:"edits"`
	}
	if err := json.Unmarshal([]byte(doc.CoreSnapshot), &coreDoc); err != nil {
		t.Fatal(err)
	}
	if field.GetInt("revision") != 2 || len(doc.Rover.Cargo) != 0 || len(coreDoc.Rover.Cargo) != 0 || doc.Rover.CargoUsed != 0 || coreDoc.Rover.CargoUsed != 0 || len(doc.Edits) != 1 || len(coreDoc.Edits) != 1 {
		t.Fatalf("cargo not cleared or edits lost: %#v %#v", doc, coreDoc)
	}
}

func TestSolarTransferRejectsInconsistentCargoWithoutMutation(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	state := json.RawMessage(`{"coreSnapshot":"{\"rover\":{\"cargo\":{\"landnam:iron\":1},\"cargoUsed\":1}}","rover":{"cargo":{"landnam:iron":2},"cargoUsed":2}}`)
	write := solarFieldWrite{Site: "solar:mars:east", OperationID: "operation-one", State: state}
	if _, err := saveSolarField(app, "player-a", write); err != nil {
		t.Fatal(err)
	}
	if _, err := transferSolarField(app, "player-a", solarFieldTransfer{Site: write.Site, Revision: 1, RunID: "mission-run-1"}); !errors.Is(err, errSolarInvalid) {
		t.Fatalf("mismatch: %v", err)
	}
	field, err := solarFieldRecord(app, "player-a", write.Site)
	if err != nil || field.GetInt("revision") != 1 {
		t.Fatalf("field mutated: %v", err)
	}
	if _, err := solarTransferRecord(app, "player-a", "mission-run-1"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("receipt created: %v", err)
	}
}

func TestSolarPartsDeliveryIsSiteBoundAndIdempotent(t *testing.T) {
	app := newLedgerTestApp(t)
	var err error
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	state, err := os.ReadFile("testdata/solar-field-engine.json")
	if err != nil {
		t.Fatal(err)
	}
	// The engine-only fixture predates the browser's terrain identity envelope.
	// Add that envelope exactly as the signed-in solar-field adapter does.
	var site map[string]json.RawMessage
	var snapshotText string
	var engineSnapshot map[string]json.RawMessage
	if json.Unmarshal(state, &site) != nil || json.Unmarshal(site["coreSnapshot"], &snapshotText) != nil || json.Unmarshal([]byte(snapshotText), &engineSnapshot) != nil {
		t.Fatal("decode engine fixture")
	}
	engineSnapshot["landnamTerrain"] = json.RawMessage(`{"version":1,"bodyId":"mars","zone":"east"}`)
	identitySnapshot, err := json.Marshal(engineSnapshot)
	if err != nil {
		t.Fatal(err)
	}
	site["coreSnapshot"], err = json.Marshal(string(identitySnapshot))
	if err != nil {
		t.Fatal(err)
	}
	state, err = json.Marshal(site)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := saveSolarField(app, "player-a", solarFieldWrite{Site: "solar:mars:east", OperationID: "initial-field", State: state}); err != nil {
		t.Fatal(err)
	}
	collection, err := app.FindCollectionByNameOrId("game_states")
	if err != nil {
		t.Fatal(err)
	}
	game := core.NewRecord(collection)
	game.Set("user", "player-a")
	game.Set("state", map[string]any{"screen": "delivery", "targetId": "mars", "deliveryTargetId": "mars", "lastCargo": map[string]int{"aluminium": 2}, "player": map[string]any{"missionRunId": "delivery-run-1", "missionPhase": "delivery", "landedSites": map[string]any{"mars": map[string]any{"landedAt": 1, "zone": "east"}}, "activeMission": map[string]any{"mission": map[string]any{"customPlan": map[string]any{"work": "deliver", "targetId": "mars", "zone": "east", "mineral": "aluminium", "amount": 2}}}}})
	if err := app.Save(game); err != nil {
		t.Fatal(err)
	}
	request := solarPartsDelivery{Site: "solar:mars:east", RunID: "delivery-run-1"}
	if _, err := deliverSolarParts(app, "player-a", solarPartsDelivery{Site: "solar:mars:west", RunID: request.RunID}); !errors.Is(err, errSolarConflict) {
		t.Fatalf("wrong site accepted: %v", err)
	}
	first, err := deliverSolarParts(app, "player-a", request)
	if err != nil || first.Revision != 2 || first.Cargo["aluminium"] != 2 {
		t.Fatalf("delivery: %#v %v", first, err)
	}
	retry, err := deliverSolarParts(app, "player-a", request)
	if err != nil || retry.Revision != first.Revision {
		t.Fatalf("retry: %#v %v", retry, err)
	}
	field, err := solarFieldRecord(app, "player-a", request.Site)
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Rover struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
		CoreSnapshot string `json:"coreSnapshot"`
	}
	raw, _ := json.Marshal(field.GetRaw("state"))
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	var snapshot struct {
		Rover struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
	}
	if err := json.Unmarshal([]byte(doc.CoreSnapshot), &snapshot); err != nil {
		t.Fatal(err)
	}
	if doc.Rover.Cargo["iron-plate"] != 2 || snapshot.Rover.Cargo["iron-plate"] != 2 || doc.Rover.CargoUsed != snapshot.Rover.CargoUsed || doc.Rover.CargoUsed != 4 {
		t.Fatalf("cargo duplicated or diverged: %#v %#v", doc.Rover, snapshot.Rover)
	}
}

func TestSolarPartsDeliveryAcceptsOutpostKit(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	state, err := os.ReadFile("testdata/solar-field-engine.json")
	if err != nil {
		t.Fatal(err)
	}
	var site map[string]json.RawMessage
	var snapshotText string
	var engine map[string]json.RawMessage
	var topRover, coreRover map[string]json.RawMessage
	if json.Unmarshal(state, &site) != nil || json.Unmarshal(site["coreSnapshot"], &snapshotText) != nil || json.Unmarshal([]byte(snapshotText), &engine) != nil ||
		json.Unmarshal(site["rover"], &topRover) != nil || json.Unmarshal(engine["rover"], &coreRover) != nil {
		t.Fatal("decode engine fixture")
	}
	// A fresh landing site has an empty rover hold with 10 cargo slots.
	for _, rover := range []map[string]json.RawMessage{topRover, coreRover} {
		rover["cargo"] = json.RawMessage(`{}`)
		rover["cargoUsed"] = json.RawMessage(`0`)
	}
	site["rover"], _ = json.Marshal(topRover)
	engine["rover"], _ = json.Marshal(coreRover)
	engine["landnamTerrain"] = json.RawMessage(`{"version":1,"bodyId":"mars","zone":"east"}`)
	identitySnapshot, err := json.Marshal(engine)
	if err != nil {
		t.Fatal(err)
	}
	site["coreSnapshot"], _ = json.Marshal(string(identitySnapshot))
	state, _ = json.Marshal(site)
	if _, err := saveSolarField(app, "player-a", solarFieldWrite{Site: "solar:mars:east", OperationID: "outpost-kit-field", State: state}); err != nil {
		t.Fatal(err)
	}
	collection, err := app.FindCollectionByNameOrId("game_states")
	if err != nil {
		t.Fatal(err)
	}
	saveState := func(cargo map[string]int) {
		records, err := app.FindAllRecords("game_states")
		if err != nil {
			t.Fatal(err)
		}
		var game *core.Record
		for _, record := range records {
			if record.GetString("user") == "player-a" {
				game = record
				break
			}
		}
		if game == nil {
			game = core.NewRecord(collection)
			game.Set("user", "player-a")
		}
		game.Set("state", map[string]any{"screen": "delivery", "targetId": "mars", "deliveryTargetId": "mars", "lastCargo": cargo, "player": map[string]any{"missionRunId": "outpost-kit-run", "missionPhase": "delivery", "landedSites": map[string]any{"mars": map[string]any{"landedAt": 1, "zone": "east"}}, "activeMission": map[string]any{"mission": map[string]any{"customPlan": map[string]any{"work": "deliver", "targetId": "mars", "zone": "east", "mineral": "aluminium", "amount": 4, "outpostKit": true}}}}})
		if err := app.Save(game); err != nil {
			t.Fatal(err)
		}
	}
	request := solarPartsDelivery{Site: "solar:mars:east", RunID: "outpost-kit-run"}
	saveState(map[string]int{"aluminium": 4, "silicon": 4})
	if _, err := deliverSolarParts(app, "player-a", request); !errors.Is(err, errSolarConflict) {
		t.Fatalf("incomplete kit accepted: %v", err)
	}
	saveState(map[string]int{"aluminium": 4, "silicon": 4, "nickel": 2})
	first, err := deliverSolarParts(app, "player-a", request)
	if err != nil || first.Revision != 2 || first.Cargo["aluminium"] != 4 || first.Cargo["silicon"] != 4 || first.Cargo["nickel"] != 2 {
		t.Fatalf("kit delivery: %#v %v", first, err)
	}
	field, err := solarFieldRecord(app, "player-a", request.Site)
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Rover struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
	}
	raw, _ := json.Marshal(field.GetRaw("state"))
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	if doc.Rover.Cargo["iron-plate"] != 4 || doc.Rover.Cargo["silica"] != 4 || doc.Rover.Cargo["titanium"] != 2 || doc.Rover.CargoUsed != 10 {
		t.Fatalf("kit cargo mismatch: %#v", doc.Rover)
	}
}

func TestSolarTransferHTTPAuthenticationAndRecovery(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		users = core.NewAuthCollection("users")
		if err := app.Save(users); err != nil {
			t.Fatal(err)
		}
	}
	newUser := func(email string) *core.Record {
		user := core.NewRecord(users)
		user.SetEmail(email)
		user.SetPassword("password12345")
		if err := app.Save(user); err != nil {
			t.Fatal(err)
		}
		return user
	}
	first, other := newUser("first@example.test"), newUser("other@example.test")
	firstToken, err := first.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	otherToken, err := other.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("LANDNAM_SOLAR_TRANSFER_ENABLED", "1")
	registerSolarFieldRoutes(app)
	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	event := &core.ServeEvent{App: app, Router: router}
	err = app.OnServe().Trigger(event, func(e *core.ServeEvent) error {
		mux, err := e.Router.BuildMux()
		if err != nil {
			return err
		}
		request := func(method, path, token, body string) *httptest.ResponseRecorder {
			rec := httptest.NewRecorder()
			req := httptest.NewRequest(method, path, strings.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			if token != "" {
				req.Header.Set("Authorization", token)
			}
			mux.ServeHTTP(rec, req)
			return rec
		}
		if res := request("GET", "/api/solar-fields?site=solar%3Amars%3Aeast", "", ""); res.Code != 401 {
			t.Fatalf("unauthenticated: %d %s", res.Code, res.Body.String())
		}
		state := json.RawMessage(`{"coreSnapshot":"{\"rover\":{\"cargo\":{\"landnam:iron\":2},\"cargoUsed\":2}}","rover":{"cargo":{"landnam:iron":2},"cargoUsed":2}}`)
		if _, err := saveSolarField(app, first.Id, solarFieldWrite{Site: "solar:mars:east", OperationID: "operation-one", State: state}); err != nil {
			t.Fatal(err)
		}
		transfer := `{"site":"solar:mars:east","revision":1,"runId":"mission-run-1"}`
		if err := os.Setenv("LANDNAM_SOLAR_TRANSFER_ENABLED", "0"); err != nil {
			t.Fatal(err)
		}
		if res := request("POST", "/api/solar-fields/transfer", firstToken, transfer); res.Code != 503 {
			t.Fatalf("disabled transfer: %d %s", res.Code, res.Body.String())
		}
		if err := os.Setenv("LANDNAM_SOLAR_TRANSFER_ENABLED", "1"); err != nil {
			t.Fatal(err)
		}
		if res := request("POST", "/api/solar-fields/transfer", firstToken, transfer); res.Code != 200 || !strings.Contains(res.Body.String(), `"landnam:iron":2`) {
			t.Fatalf("transfer: %d %s", res.Code, res.Body.String())
		}
		if res := request("GET", "/api/solar-fields/transfer?runId=mission-run-1", firstToken, ""); res.Code != 200 || !strings.Contains(res.Body.String(), `"landnam:iron":2`) {
			t.Fatalf("recovery: %d %s", res.Code, res.Body.String())
		}
		if res := request("GET", "/api/solar-fields/transfer?runId=mission-run-1", otherToken, ""); res.Code != 404 {
			t.Fatalf("cross-account recovery: %d %s", res.Code, res.Body.String())
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// Fixture generated by the vendored Takeon Simulation.serialize(), after
// seeding two units of iron into its rover. This guards the Go snapshot format.
func TestSolarTransferRealEngineSnapshot(t *testing.T) {
	state, err := os.ReadFile("testdata/solar-field-engine.json")
	if err != nil {
		t.Fatal(err)
	}
	after, cargo, err := extractSolarCargo(state)
	if err != nil {
		t.Fatal(err)
	}
	if cargo["landnam:iron"] != 2 {
		t.Fatalf("incorrect cargo: %v", cargo)
	}
	var doc struct {
		CoreSnapshot string `json:"coreSnapshot"`
		Rover        struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
	}
	if err := json.Unmarshal(after, &doc); err != nil {
		t.Fatal(err)
	}
	if len(doc.Rover.Cargo) != 0 || doc.Rover.CargoUsed != 0 {
		t.Fatal("host cargo remains")
	}
}

func TestExtractSolarCargoKeepsSiteStock(t *testing.T) {
	state := json.RawMessage(`{"coreSnapshot":"{\"rover\":{\"cargo\":{\"landnam:iron\":2,\"titanium\":1},\"cargoUsed\":3}}","rover":{"cargo":{"landnam:iron":2,"titanium":1},"cargoUsed":3}}`)
	after, cargo, err := extractSolarCargo(state)
	if err != nil {
		t.Fatal(err)
	}
	if len(cargo) != 1 || cargo["landnam:iron"] != 2 {
		t.Fatalf("incorrect cargo: %v", cargo)
	}
	var doc struct {
		CoreSnapshot string `json:"coreSnapshot"`
		Rover        struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
	}
	if err := json.Unmarshal(after, &doc); err != nil {
		t.Fatal(err)
	}
	if len(doc.Rover.Cargo) != 1 || doc.Rover.Cargo["titanium"] != 1 || doc.Rover.CargoUsed != 1 {
		t.Fatalf("host site stock changed: %+v", doc.Rover)
	}
	var core struct {
		Rover struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
	}
	if err := json.Unmarshal([]byte(doc.CoreSnapshot), &core); err != nil {
		t.Fatal(err)
	}
	if len(core.Rover.Cargo) != 1 || core.Rover.Cargo["titanium"] != 1 || core.Rover.CargoUsed != 1 {
		t.Fatalf("core site stock changed: %+v", core.Rover)
	}
}

func TestExtractSolarCargoAllowsSiteStockOnly(t *testing.T) {
	state := json.RawMessage(`{"coreSnapshot":"{\"rover\":{\"cargo\":{\"titanium\":1},\"cargoUsed\":1}}","rover":{"cargo":{"titanium":1},"cargoUsed":1}}`)
	after, cargo, err := extractSolarCargo(state)
	if err != nil {
		t.Fatal(err)
	}
	if len(cargo) != 0 {
		t.Fatalf("unexpected cargo: %v", cargo)
	}
	var doc struct {
		Rover struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
	}
	if err := json.Unmarshal(after, &doc); err != nil {
		t.Fatal(err)
	}
	if len(doc.Rover.Cargo) != 1 || doc.Rover.Cargo["titanium"] != 1 || doc.Rover.CargoUsed != 1 {
		t.Fatalf("host site stock changed: %+v", doc.Rover)
	}
}

func TestSolarMissionTransferCommitsCargoAndFieldTogether(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	col, err := app.FindCollectionByNameOrId("game_states")
	if err != nil {
		t.Fatal(err)
	}
	save := core.NewRecord(col)
	save.Set("user", "player-a")
	save.Set("state", json.RawMessage(`{"targetId":"mars","player":{"missionRunId":"mission-run-1","missionPhase":"mining","activeMission":{"mission":{"customPlan":{"work":"mine","targetId":"mars","zone":"east"}}},"francs":123}}`))
	if err := app.Save(save); err != nil {
		t.Fatal(err)
	}
	state := json.RawMessage(`{"id":"solar:mars:east","coreSnapshot":"{\"rover\":{\"cargo\":{\"landnam:iron\":2},\"cargoUsed\":2}}","rover":{"cargo":{"landnam:iron":2},"cargoUsed":2}}`)
	if _, err := saveSolarField(app, "player-a", solarFieldWrite{Site: "solar:mars:east", OperationID: "operation-one", State: state}); err != nil {
		t.Fatal(err)
	}
	request := solarFieldTransfer{Site: "solar:mars:east", Revision: 1, RunID: "mission-run-1"}
	wrong := request
	wrong.RunID = "other-run-1"
	if _, err := transferSolarFieldWithMission(app, "player-a", wrong, true); !errors.Is(err, errSolarConflict) {
		t.Fatalf("wrong mission: %v", err)
	}
	field, _ := solarFieldRecord(app, "player-a", request.Site)
	if field.GetInt("revision") != 1 {
		t.Fatal("failed transfer changed field")
	}
	wrongSite := request
	wrongSite.Site = "solar:mars:west"
	if _, err := transferSolarFieldWithMission(app, "player-a", wrongSite, true); !errors.Is(err, errSolarConflict) {
		t.Fatalf("wrong site: %v", err)
	}
	receipt, err := transferSolarFieldWithMission(app, "player-a", request, true)
	if err != nil || receipt.Cargo["landnam:iron"] != 2 {
		t.Fatalf("transfer: %#v %v", receipt, err)
	}
	saved, err := app.FindRecordById("game_states", save.Id)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(saved.GetRaw("state"))
	var result struct {
		Player struct {
			Cargo  map[string]int `json:"miningCargoInProgress"`
			Francs int            `json:"francs"`
		} `json:"player"`
	}
	if err := json.Unmarshal(raw, &result); err != nil {
		t.Fatal(err)
	}
	var durable struct {
		Screen string
		Player struct {
			MissionPhase           string
			LandingReturnStartedAt int64
			SolarCargoReturn       struct {
				RunID string
				Site  string
			}
		}
	}
	if err := json.Unmarshal(raw, &durable); err != nil || durable.Screen != "landing" || durable.Player.MissionPhase != "landing" || durable.Player.LandingReturnStartedAt == 0 || durable.Player.SolarCargoReturn.RunID != request.RunID || durable.Player.SolarCargoReturn.Site != request.Site {
		t.Fatalf("return state not committed: %s %v", raw, err)
	}
	if result.Player.Cargo["iron"] != 2 || result.Player.Francs != 123 {
		t.Fatalf("mission progress: %s", raw)
	}
	retry, err := transferSolarFieldWithMission(app, "player-a", request, true)
	if err != nil || retry.Revision != receipt.Revision || retry.Cargo["landnam:iron"] != 2 {
		t.Fatalf("retry: %#v %v", retry, err)
	}
}

func TestSolarMissionTransferKeepsSiteStockInField(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	col, err := app.FindCollectionByNameOrId("game_states")
	if err != nil {
		t.Fatal(err)
	}
	save := core.NewRecord(col)
	save.Set("user", "player-a")
	save.Set("state", json.RawMessage(`{"targetId":"mars","player":{"missionRunId":"mission-run-stock","missionPhase":"mining","activeMission":{"mission":{"customPlan":{"work":"mine","targetId":"mars","zone":"east"}}}}}`))
	if err := app.Save(save); err != nil {
		t.Fatal(err)
	}
	state := json.RawMessage(`{"id":"solar:mars:east","coreSnapshot":"{\"rover\":{\"cargo\":{\"landnam:iron\":2,\"titanium\":1},\"cargoUsed\":3}}","rover":{"cargo":{"landnam:iron":2,"titanium":1},"cargoUsed":3}}`)
	if _, err := saveSolarField(app, "player-a", solarFieldWrite{Site: "solar:mars:east", OperationID: "operation-stock", State: state}); err != nil {
		t.Fatal(err)
	}
	request := solarFieldTransfer{Site: "solar:mars:east", Revision: 1, RunID: "mission-run-stock"}
	receipt, err := transferSolarFieldWithMission(app, "player-a", request, true)
	if err != nil || len(receipt.Cargo) != 1 || receipt.Cargo["landnam:iron"] != 2 {
		t.Fatalf("transfer: %#v %v", receipt, err)
	}
	field, err := solarFieldRecord(app, "player-a", request.Site)
	if err != nil {
		t.Fatal(err)
	}
	rawField, err := json.Marshal(field.GetRaw("state"))
	if err != nil {
		t.Fatal(err)
	}
	var stored struct {
		CoreSnapshot string `json:"coreSnapshot"`
		Rover        struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
	}
	if err := json.Unmarshal(rawField, &stored); err != nil {
		t.Fatal(err)
	}
	if len(stored.Rover.Cargo) != 1 || stored.Rover.Cargo["titanium"] != 1 || stored.Rover.CargoUsed != 1 {
		t.Fatalf("host site stock changed: %+v", stored.Rover)
	}
	var coreDoc struct {
		Rover struct {
			Cargo     map[string]int64 `json:"cargo"`
			CargoUsed int64            `json:"cargoUsed"`
		} `json:"rover"`
	}
	if err := json.Unmarshal([]byte(stored.CoreSnapshot), &coreDoc); err != nil {
		t.Fatal(err)
	}
	if len(coreDoc.Rover.Cargo) != 1 || coreDoc.Rover.Cargo["titanium"] != 1 || coreDoc.Rover.CargoUsed != 1 {
		t.Fatalf("core site stock changed: %+v", coreDoc.Rover)
	}
	saved, err := app.FindRecordById("game_states", save.Id)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(saved.GetRaw("state"))
	var result struct {
		Player struct {
			Cargo map[string]int `json:"miningCargoInProgress"`
		} `json:"player"`
	}
	if err := json.Unmarshal(raw, &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Player.Cargo) != 1 || result.Player.Cargo["iron"] != 2 {
		t.Fatalf("mission cargo: %s", raw)
	}
}

func TestSolarTransferAllowsEmptyHold(t *testing.T) {
	state := json.RawMessage(`{"coreSnapshot":"{\"rover\":{\"cargo\":{},\"cargoUsed\":0}}","rover":{"cargo":{},"cargoUsed":0}}`)
	cleared, cargo, err := extractSolarCargo(state)
	if err != nil || len(cargo) != 0 || len(cleared) == 0 {
		t.Fatalf("empty return: %s %#v %v", cleared, cargo, err)
	}
}

func TestSolarMissionTransferSignedInAndReceiptRecovery(t *testing.T) {
	app := newLedgerTestApp(t)
	userID := ledgerTestUser(t, app, "miner@example.test", "miner-solar")
	otherID := ledgerTestUser(t, app, "other-miner@example.test", "other-miner-solar")
	user, err := app.FindRecordById("users", userID)
	if err != nil {
		t.Fatal(err)
	}
	other, err := app.FindRecordById("users", otherID)
	if err != nil {
		t.Fatal(err)
	}
	token, err := user.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	otherToken, err := other.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	col, err := app.FindCollectionByNameOrId("game_states")
	if err != nil {
		t.Fatal(err)
	}
	save := core.NewRecord(col)
	save.Set("user", userID)
	save.Set("state", json.RawMessage(`{"targetId":"mars","player":{"missionRunId":"mission-run-1","missionPhase":"mining","activeMission":{"mission":{"customPlan":{"work":"mine","targetId":"mars","zone":"east"}}},"francs":123}}`))
	if err := app.Save(save); err != nil {
		t.Fatal(err)
	}
	registerSolarFieldRoutes(app)
	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	event := &core.ServeEvent{App: app, Router: router}
	err = app.OnServe().Trigger(event, func(e *core.ServeEvent) error {
		mux, err := e.Router.BuildMux()
		if err != nil {
			return err
		}
		request := func(method, path, token, body string) *httptest.ResponseRecorder {
			rec := httptest.NewRecorder()
			req := httptest.NewRequest(method, path, strings.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			if token != "" {
				req.Header.Set("Authorization", token)
			}
			mux.ServeHTTP(rec, req)
			return rec
		}
		state := json.RawMessage(`{"coreSnapshot":"{\"rover\":{\"cargo\":{\"landnam:nickel\":2},\"cargoUsed\":2}}","rover":{"cargo":{"landnam:nickel":2},"cargoUsed":2}}`)
		if _, err := saveSolarField(app, userID, solarFieldWrite{Site: "solar:mars:east", OperationID: "operation-one", State: state}); err != nil {
			t.Fatal(err)
		}
		body := `{"site":"solar:mars:east","revision":1,"runId":"mission-run-1"}`
		if res := request("POST", "/api/solar-fields/mission-transfer", "", body); res.Code != 401 {
			t.Fatalf("unsigned: %d", res.Code)
		}
		if res := request("POST", "/api/solar-fields/mission-transfer", otherToken, body); res.Code != 409 {
			t.Fatalf("other user: %d %s", res.Code, res.Body.String())
		}
		for i := 0; i < 2; i++ {
			if res := request("POST", "/api/solar-fields/mission-transfer", token, body); res.Code != 200 || !strings.Contains(res.Body.String(), `"landnam:nickel":2`) {
				t.Fatalf("transfer/retry: %d %s", res.Code, res.Body.String())
			}
		}
		if res := request("GET", "/api/solar-fields/transfer?runId=mission-run-1", token, ""); res.Code != 200 || !strings.Contains(res.Body.String(), `"landnam:nickel":2`) {
			t.Fatalf("recovery: %d %s", res.Code, res.Body.String())
		}
		if res := request("GET", "/api/solar-fields/transfer?runId=mission-run-1", otherToken, ""); res.Code != 404 {
			t.Fatalf("private receipt: %d", res.Code)
		}
		saved, err := app.FindRecordById("game_states", save.Id)
		if err != nil {
			t.Fatal(err)
		}
		raw, _ := json.Marshal(saved.GetRaw("state"))
		if !strings.Contains(string(raw), `"nickel":2`) {
			t.Fatalf("mission cargo missing: %s", raw)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestSolarMissionTransferEmptyHoldIsRecoverable(t *testing.T) {
	app := newLedgerTestApp(t)
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	col, err := app.FindCollectionByNameOrId("game_states")
	if err != nil {
		t.Fatal(err)
	}
	save := core.NewRecord(col)
	save.Set("user", "player-a")
	save.Set("state", json.RawMessage(`{"targetId":"mars","player":{"missionRunId":"mission-run-1","missionPhase":"mining","activeMission":{"mission":{"customPlan":{"work":"mine","targetId":"mars","zone":"east"}}}}}`))
	if err := app.Save(save); err != nil {
		t.Fatal(err)
	}
	state := json.RawMessage(`{"coreSnapshot":"{\"rover\":{\"cargo\":{},\"cargoUsed\":0}}","rover":{"cargo":{},"cargoUsed":0}}`)
	if _, err := saveSolarField(app, "player-a", solarFieldWrite{Site: "solar:mars:east", OperationID: "operation-one", State: state}); err != nil {
		t.Fatal(err)
	}
	req := solarFieldTransfer{Site: "solar:mars:east", Revision: 1, RunID: "mission-run-1"}
	receipt, err := transferSolarFieldWithMission(app, "player-a", req, true)
	if err != nil {
		t.Fatal(err)
	}
	retry, err := transferSolarFieldWithMission(app, "player-a", req, true)
	if err != nil || retry.Revision != receipt.Revision || len(retry.Cargo) != 0 {
		t.Fatalf("retry: %#v %v", retry, err)
	}
}

func TestSolarTransferSchemaRepairsExistingRequiredCargo(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	col, err := app.FindCollectionByNameOrId("solar_field_transfers")
	if err != nil {
		t.Fatal(err)
	}
	cargo := col.Fields.GetByName("cargo").(*core.JSONField)
	cargo.Required = true
	if err := app.Save(col); err != nil {
		t.Fatal(err)
	}
	if err := ensureSolarFields(app); err != nil {
		t.Fatal(err)
	}
	col, err = app.FindCollectionByNameOrId("solar_field_transfers")
	if err != nil {
		t.Fatal(err)
	}
	if col.Fields.GetByName("cargo").(*core.JSONField).Required {
		t.Fatal("empty cargo is still rejected")
	}
}
