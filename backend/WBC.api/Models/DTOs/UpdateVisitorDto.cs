
using System.ComponentModel.DataAnnotations;

namespace WBC.api.Models.DTOs;

public class UpdateVisitorDto
{
    [Required]
    [StringLength(100, MinimumLength = 2)]
    public string FirstName { get; set; } = string.Empty;

    [Required]
    [StringLength(100, MinimumLength = 2)]
    public string LastName { get; set; } = string.Empty;

    [Required]
    [Phone]
    [StringLength(20, MinimumLength = 7)]
    public string ContactNumber { get; set; } = string.Empty;

    [StringLength(50)]
    public string? RelationshipToPrisoner { get; set; }

    [StringLength(50)]
    public string? ValidIDType { get; set; }

    [StringLength(100)]
    public string? ValidIDNumber { get; set; }
}
