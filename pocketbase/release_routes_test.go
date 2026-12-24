package main

import (
	"fmt"
	"github.com/pocketbase/pocketbase/apis"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"github.com/pocketbase/pocketbase/tools/types"
)

func TestReleasePhysicalDestination(t *testing.T) {
	for _, id := range []string{"moon", "mercury", "venus", "mars", "earth", "earth-orbit-transit-telescope", "orionids-shower-field"} {
		if !releasePhysicalDestination(id) {
			t.Errorf("permitted %s rejected", id)
		}
	}
	for _, id := range []string{"eros", "psyche", "jupiter", "europa", "titan", "neptune", "discovered-1", ""} {
		if releasePhysicalDestination(id) {
			t.Errorf("forbidden %s permitted", id)
		}
	}
	if physicalAnomalyMiningEnabled {
		t.Fatal("timed asteroid mining must not bypass release scope")
	}
}

func TestReleaseMissionAPIRejectsPhysicalRoutes(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	users := core.NewAuthCollection("release_test_users")
	if err := app.Save(users); err != nil {
		t.Fatal(err)
	}
	user := core.NewRecord(users)
	user.SetEmail("release@example.test")
	user.SetPassword("long-test-password")
	if err := app.Save(user); err != nil {
		t.Fatal(err)
	}
	token, err := user.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"mission_runs", "mission_log"} {
		col := core.NewBaseCollection(name)
		col.CreateRule = types.Pointer("@request.auth.id != '' && user = @request.auth.id")
		col.UpdateRule = types.Pointer("user = @request.auth.id")
		col.Fields.Add(&core.TextField{Name: "user"}, &core.TextField{Name: "target_id"}, &core.TextField{Name: "status"}, &core.NumberField{Name: "payout_francs"})
		if err := app.Save(col); err != nil {
			t.Fatal(err)
		}
	}
	col, err := app.FindCollectionByNameOrId("mission_runs")
	if err != nil {
		t.Fatal(err)
	}
	legacy := core.NewRecord(col)
	legacy.Set("user", user.Id)
	legacy.Set("target_id", "eros")
	legacy.Set("status", "in_progress")
	if err := app.Save(legacy); err != nil {
		t.Fatal(err)
	}
	registerReleaseRouteGuards(app)
	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	err = app.OnServe().Trigger(&core.ServeEvent{App: app, Router: router}, func(e *core.ServeEvent) error {
		mux, err := e.Router.BuildMux()
		if err != nil {
			return err
		}
		for _, c := range []struct {
			name, method, path, body string
			status                   int
			content                  string
		}{
			{"inner launch", "POST", "/api/collections/mission_runs/records", fmt.Sprintf(`{"user":%q,"target_id":"mars","status":"in_progress"}`, user.Id), 200, "mars"},
			{"asteroid launch", "POST", "/api/collections/mission_runs/records", fmt.Sprintf(`{"user":%q,"target_id":"eros","status":"in_progress"}`, user.Id), 403, "locked"},
			{"outer payout", "POST", "/api/collections/mission_log/records", fmt.Sprintf(`{"user":%q,"target_id":"europa","payout_francs":100}`, user.Id), 403, "locked"},
			{"legacy payout", "PATCH", "/api/collections/mission_runs/records/" + legacy.Id, `{"status":"completed","payout_francs":100}`, 403, "locked"},
		} {
			t.Run(c.name, func(t *testing.T) {
				rec := httptest.NewRecorder()
				req := httptest.NewRequest(c.method, c.path, strings.NewReader(c.body))
				req.Header.Set("Authorization", token)
				req.Header.Set("Content-Type", "application/json")
				mux.ServeHTTP(rec, req)
				if rec.Code != c.status || !strings.Contains(rec.Body.String(), c.content) {
					t.Fatalf("got %d %s, expected %d %s", rec.Code, rec.Body.String(), c.status, c.content)
				}
			})
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	saved, err := app.FindRecordById("mission_runs", legacy.Id)
	if err != nil {
		t.Fatal(err)
	}
	if saved.GetString("status") != "in_progress" || saved.GetFloat("payout_francs") != 0 {
		t.Fatal("legacy history modified")
	}
}
