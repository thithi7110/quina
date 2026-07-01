package statusconv

import (
	"testing"

	propertyv1 "github.com/naitokenji/quina/gen/go/property/v1"
)

func TestRoundTrip(t *testing.T) {
	cases := []struct {
		status propertyv1.PropertyStatus
		text   string
	}{
		{propertyv1.PropertyStatus_PROPERTY_STATUS_VACANT, "vacant"},
		{propertyv1.PropertyStatus_PROPERTY_STATUS_ACTIVE, "active"},
		{propertyv1.PropertyStatus_PROPERTY_STATUS_COMPLETED, "completed"},
	}
	for _, c := range cases {
		if got := ToText(c.status); got != c.text {
			t.Errorf("ToText(%v) = %q, want %q", c.status, got, c.text)
		}
		if got := FromText(c.text); got != c.status {
			t.Errorf("FromText(%q) = %v, want %v", c.text, got, c.status)
		}
	}
}

func TestUnspecified(t *testing.T) {
	if got := ToText(propertyv1.PropertyStatus_PROPERTY_STATUS_UNSPECIFIED); got != "" {
		t.Errorf("ToText(UNSPECIFIED) = %q, want empty", got)
	}
	if got := FromText("bogus"); got != propertyv1.PropertyStatus_PROPERTY_STATUS_UNSPECIFIED {
		t.Errorf("FromText(bogus) = %v, want UNSPECIFIED", got)
	}
}
