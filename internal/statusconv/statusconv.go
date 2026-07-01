// Package statusconv は PropertyStatus enum と DB上のテキスト表現を相互変換する。
package statusconv

import propertyv1 "github.com/naitokenji/quina/gen/go/property/v1"

// ToText は enum をDB保存用のテキストへ変換する。
func ToText(s propertyv1.PropertyStatus) string {
	switch s {
	case propertyv1.PropertyStatus_PROPERTY_STATUS_VACANT:
		return "vacant"
	case propertyv1.PropertyStatus_PROPERTY_STATUS_ACTIVE:
		return "active"
	case propertyv1.PropertyStatus_PROPERTY_STATUS_COMPLETED:
		return "completed"
	default:
		return ""
	}
}

// FromText はDBのテキストを enum へ変換する。
func FromText(s string) propertyv1.PropertyStatus {
	switch s {
	case "vacant":
		return propertyv1.PropertyStatus_PROPERTY_STATUS_VACANT
	case "active":
		return propertyv1.PropertyStatus_PROPERTY_STATUS_ACTIVE
	case "completed":
		return propertyv1.PropertyStatus_PROPERTY_STATUS_COMPLETED
	default:
		return propertyv1.PropertyStatus_PROPERTY_STATUS_UNSPECIFIED
	}
}
