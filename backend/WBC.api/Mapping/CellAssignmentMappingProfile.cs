using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class CellAssignmentMappingProfile : Profile
{
    public CellAssignmentMappingProfile()
    {
        // Database entity → API response
        CreateMap<cellassignment, CellAssignmentResponseDto>();

        // Create request → Database entity
        CreateMap<CreateCellAssignmentDto, cellassignment>();

        // Update request → Existing database entity
        CreateMap<UpdateCellAssignmentDto, cellassignment>();
    }
}
