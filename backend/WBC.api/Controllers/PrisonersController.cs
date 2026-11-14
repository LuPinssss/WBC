using Microsoft.AspNetCore.Mvc;

[ApiController]
[Route("api/[controller]")]
public class PrisonersController : ControllerBase
{
    [HttpGet]
    public IActionResult GetPrisoners(){
        return Ok();
    }
}