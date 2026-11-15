
using Microsoft.AspNetCore.Mvc;
using WBC.Api.Models;

[ApiController]
[Route("api/[controller]")]
public class PrisonersController : ControllerBase
{
    private List<Prisoner> prisoners = new List<Prisoner>();
    private int nextId = 3;

    // Constructor: Initialize temporary sample data
    public PrisonersController()
    {
        prisoners.Add(new Prisoner
        {
            PrisonerId = 1,
            FirstName = "John",
            LastName = "Doe",
            Classification = "High"
        });

        prisoners.Add(new Prisoner
        {
            PrisonerId = 2,
            FirstName = "Mark",
            LastName = "Smith",
            Classification = "Low"
        });
    }

    // READ: Get all prisoners
    [HttpGet]
    public IActionResult GetPrisoners()
    {
        return Ok(prisoners);
    }

    // READ: Get prisoner by ID
    [HttpGet("{id}")]
    public IActionResult GetPrisonerById(int id)
    {
        var prisoner = prisoners.FirstOrDefault(p => p.PrisonerId == id);

        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }

        return Ok(prisoner);
    }

    // CREATE: Add a prisoner
    [HttpPost]
    public IActionResult CreatePrisoner(Prisoner newPrisoner)
    {
        newPrisoner.PrisonerId = nextId++;

        prisoners.Add(newPrisoner);

        return CreatedAtAction(
            nameof(GetPrisonerById),
            new { id = newPrisoner.PrisonerId },
            newPrisoner
        );
    }

    // UPDATE: Modify a prisoner
    [HttpPut("{id}")]
    public IActionResult UpdatePrisoner(int id, Prisoner updatedPrisoner)
    {
        var prisoner = prisoners.FirstOrDefault(p => p.PrisonerId == id);

        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }

        prisoner.FirstName = updatedPrisoner.FirstName;
        prisoner.LastName = updatedPrisoner.LastName;
        prisoner.Classification = updatedPrisoner.Classification;

        return Ok(prisoner);
    }

    // DELETE: Remove a prisoner
    [HttpDelete("{id}")]
    public IActionResult DeletePrisoner(int id)
    {
        var prisoner = prisoners.FirstOrDefault(p => p.PrisonerId == id);

        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }

        prisoners.Remove(prisoner);

        return Ok("Prisoner successfully deleted.");
    }
}
